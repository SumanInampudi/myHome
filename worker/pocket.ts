import type { Hono } from "hono";
import { accountBalances } from "./accounts";
import { numberOf, optionalDay } from "./db";
import { InputError } from "./errors";
import { parseMonth, shiftMonth } from "./months";
import { istToday } from "./reports";
import { moveCategories, spreadMoves } from "./spread";
import type { AppEnv, BookDb } from "./types";

type DayTotal = { date: string; count: number; amountCents: number };
type Line = { name: string; totalCents: number };
type Hit = {
  kind: "expense" | "income" | "owed" | "owe" | "fund";
  id: string;
  day: string;
  amountCents: number;
  label: string;
  note: string;
  meta: string;
  link: string;
  score: number;
};

const LONG_MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

function dayOrdinal(day: number): string {
  const teen = day % 100;
  if (teen >= 11 && teen <= 13) return `${day}th`;
  if (day % 10 === 1) return `${day}st`;
  if (day % 10 === 2) return `${day}nd`;
  if (day % 10 === 3) return `${day}rd`;
  return `${day}th`;
}

function formatDate(iso: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!match) return iso;
  return `${match[3]}/${match[2]}/${match[1]}`;
}

function formatDateLong(iso: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!match) return iso;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));
  return `${LONG_MONTHS[month - 1]} ${dayOrdinal(day)} ${year}, ${WEEKDAYS[date.getUTCDay()]}`;
}

function likeOf(query: string): string {
  return `%${query.replace(/[\\%_]/g, "\\$&")}%`;
}

function amountCentsOf(query: string): number | null {
  const typed = query.trim().toLowerCase().replace(/[₹,\s]/g, "").replace(/^rs\.?/, "");
  if (!/^\d+(\.\d{1,2})?$/.test(typed)) return null;
  return Math.round(Number(typed) * 100);
}

/** Same ranking the search page used: 3 amount, 2 a word, 1 digits in the amount or date. */
function scoreOf(query: string, amountCents: number, day: string, words: (string | null | undefined)[]): number {
  const text = query.trim().toLowerCase();
  if (!text) return 0;
  const typed = text.replace(/[₹,\s]/g, "").replace(/^rs\.?/, "");
  const rupees = (amountCents / 100).toFixed(2);
  if (/^\d+(\.\d{1,2})?$/.test(typed) && Number(typed) * 100 === amountCents) return 3;
  const haystack = [...words, day, formatDate(day), formatDateLong(day), rupees, String(Math.round(amountCents / 100))].join(" ").toLowerCase();
  if (haystack.includes(text)) return 2;
  const digits = text.replace(/\D/g, "");
  if (digits.length >= 2 && (rupees.replace(/\D/g, "").includes(digits) || day.replace(/\D/g, "").includes(digits))) return 1;
  return 0;
}

function focusLink(page: string, id: string, day?: string): string {
  return `${page}?${new URLSearchParams(day ? { focus: id, day } : { focus: id })}`;
}

function payMeta(method: string | null, accountId: string | null, accountName: string | null): string {
  const payment = method || "Not set";
  const bank = accountId && accountId !== "cash" && accountName && accountName !== payment ? accountName : "";
  return [payment, bank].filter(Boolean).join(" · ");
}

function daysBetween(from: string, to: string): number {
  const start = Date.parse(`${from}T00:00:00Z`);
  const end = Date.parse(`${to}T00:00:00Z`);
  if (!Number.isFinite(start) || !Number.isFinite(end)) return 0;
  return Math.max(0, Math.round((end - start) / 86400000));
}

async function owedCents(db: BookDb): Promise<number> {
  const [rows, payments] = await Promise.all([
    db.prepare("SELECT id, amount_cents FROM receivables").all<{ id: string; amount_cents: number }>(),
    db.prepare("SELECT receivable_id, SUM(amount_cents) AS paid FROM receivable_payments GROUP BY receivable_id").all<{ receivable_id: string; paid: number }>(),
  ]);
  const paid = new Map(payments.results.map((row) => [row.receivable_id, numberOf(row.paid)]));
  return rows.results.reduce((sum, row) => sum + Math.max(0, numberOf(row.amount_cents) - (paid.get(row.id) ?? 0)), 0);
}

async function dueCents(db: BookDb): Promise<number> {
  const today = istToday();
  const [rows, payments] = await Promise.all([
    db.prepare("SELECT id, borrowed_on, amount_cents, COALESCE(interest_rate_monthly, 0) AS rate FROM payables").all<{
      id: string;
      borrowed_on: string;
      amount_cents: number;
      rate: number;
    }>(),
    db.prepare("SELECT payable_id, paid_on, amount_cents, COALESCE(interest_cents, 0) AS interest_cents FROM payable_payments ORDER BY paid_on DESC").all<{
      payable_id: string;
      paid_on: string;
      amount_cents: number;
      interest_cents: number;
    }>(),
  ]);
  const byPayable = new Map<string, { paid_on: string; amount_cents: number; interest_cents: number }[]>();
  for (const payment of payments.results) {
    const list = byPayable.get(payment.payable_id) ?? [];
    list.push(payment);
    byPayable.set(payment.payable_id, list);
  }
  let total = 0;
  for (const row of rows.results) {
    const history = byPayable.get(row.id) ?? [];
    const paid = history.reduce((sum, payment) => sum + numberOf(payment.amount_cents), 0);
    const remaining = Math.max(0, numberOf(row.amount_cents) - paid);
    const rate = numberOf(row.rate);
    const lastInterest = history.find((payment) => numberOf(payment.interest_cents) > 0);
    const since = lastInterest ? lastInterest.paid_on : row.borrowed_on;
    const accrued = remaining === 0 || rate <= 0 ? 0 : Math.round((remaining * rate * daysBetween(since, today)) / (100 * 30));
    total += remaining + accrued;
  }
  return total;
}

async function investedCents(db: BookDb): Promise<number> {
  const { results } = await db
    .prepare("SELECT id, kind, cost_cents, buy_id FROM fund_entries")
    .all<{ id: string; kind: "buy" | "sell"; cost_cents: number; buy_id: string | null }>();
  const sold = new Map<string, number>();
  for (const row of results) {
    if (row.kind === "sell" && row.buy_id) sold.set(row.buy_id, (sold.get(row.buy_id) ?? 0) + numberOf(row.cost_cents));
  }
  return results
    .filter((row) => row.kind === "buy")
    .reduce((sum, row) => sum + Math.max(0, numberOf(row.cost_cents) - (sold.get(row.id) ?? 0)), 0);
}

export async function overviewOf(db: BookDb) {
  const [balances, expenses, owed, due, invested] = await Promise.all([
    accountBalances(db),
    db.prepare("SELECT COALESCE(SUM(amount_cents), 0) AS total FROM expenses").first<{ total: number }>(),
    owedCents(db),
    dueCents(db),
    investedCents(db),
  ]);
  const cashCents = balances.accounts.filter((account) => account.kind === "cash").reduce((sum, account) => sum + account.balanceCents, 0);
  const bankCents = balances.accounts.filter((account) => account.kind === "bank").reduce((sum, account) => sum + account.balanceCents, 0);
  return {
    cashCents,
    bankCents,
    expensesCents: numberOf(expenses?.total),
    accounts: balances.accounts,
    owedCents: owed,
    dueCents: due,
    investedCents: invested,
  };
}

async function dayTotals(db: BookDb, table: "expenses" | "revenues", column: "spent_on" | "received_on", from: string | null, to: string | null): Promise<DayTotal[]> {
  const where: string[] = [];
  const binds: string[] = [];
  if (from) {
    where.push(`${column} >= ?`);
    binds.push(from);
  }
  if (to) {
    where.push(`${column} <= ?`);
    binds.push(to);
  }
  const sql = `SELECT ${column} AS date, COUNT(*) AS n, COALESCE(SUM(amount_cents), 0) AS total
    FROM ${table}${where.length ? ` WHERE ${where.join(" AND ")}` : ""}
    GROUP BY ${column}`;
  const statement = db.prepare(sql);
  const { results } = await (binds.length ? statement.bind(...binds) : statement).all<{ date: string; n: number; total: number }>();
  return results.map((row) => ({ date: row.date, count: numberOf(row.n), amountCents: numberOf(row.total) }));
}

function keepHits(query: string, hits: Hit[]): Hit[] {
  return hits
    .map((hit) => ({ ...hit, score: scoreOf(query, hit.amountCents, hit.day, [hit.note, hit.label, hit.meta]) }))
    .filter((hit) => hit.score > 0)
    .sort((a, b) => b.score - a.score || (a.day < b.day ? 1 : a.day > b.day ? -1 : 0));
}

function searchBinds(likeCount: number, like: string, amount: number | null, digits: string): unknown[] {
  const values: unknown[] = Array.from({ length: likeCount }, () => like);
  if (amount !== null) values.push(amount);
  if (digits.length >= 2) values.push(`%${digits}%`);
  return values;
}

function amountOrDay(amountColumn: string, dayColumn: string, amount: number | null, digits: string): string {
  const parts: string[] = [];
  if (amount !== null) parts.push(`${amountColumn} = ?`);
  if (digits.length >= 2) parts.push(`REPLACE(${dayColumn}, '-', '') LIKE ?`);
  return parts.length ? ` OR ${parts.join(" OR ")}` : "";
}

export async function searchBooks(db: BookDb, raw: string) {
  const query = raw.trim().slice(0, 80);
  if (!query) return { hits: [] as Hit[], total: 0 };
  const like = likeOf(query);
  const amount = amountCentsOf(query);
  const digits = query.replace(/\D/g, "");

  const [expenses, revenues, lent, borrowed, funds] = await Promise.all([
    db.prepare(
      `SELECT e.id, e.spent_on AS day, e.amount_cents, e.note, c.name AS label, pm.name AS method,
              COALESCE(e.account_id, '') AS account_id, acct.name AS account_name
       FROM expenses e
       JOIN expense_categories c ON c.id = e.category_id
       LEFT JOIN payment_methods pm ON pm.id = e.payment_method_id
       LEFT JOIN accounts acct ON acct.id = e.account_id
       WHERE e.note LIKE ? ESCAPE '\\' OR c.name LIKE ? ESCAPE '\\' OR COALESCE(pm.name, '') LIKE ? ESCAPE '\\'
          OR COALESCE(e.receipt_name, '') LIKE ? ESCAPE '\\' OR COALESCE(acct.name, '') LIKE ? ESCAPE '\\'
          OR e.spent_on LIKE ? ESCAPE '\\'${amountOrDay("e.amount_cents", "e.spent_on", amount, digits)}
       LIMIT 200`,
    )
      .bind(...searchBinds(6, like, amount, digits))
      .all<{ id: string; day: string; amount_cents: number; note: string; label: string; method: string | null; account_id: string; account_name: string | null }>(),
    db.prepare(
      `SELECT r.id, r.received_on AS day, r.amount_cents, r.note, c.name AS label, pm.name AS method,
              COALESCE(r.account_id, '') AS account_id, acct.name AS account_name
       FROM revenues r
       JOIN revenue_components c ON c.id = r.component_id
       LEFT JOIN payment_methods pm ON pm.id = r.payment_method_id
       LEFT JOIN accounts acct ON acct.id = r.account_id
       WHERE r.note LIKE ? ESCAPE '\\' OR c.name LIKE ? ESCAPE '\\' OR COALESCE(pm.name, '') LIKE ? ESCAPE '\\'
          OR COALESCE(acct.name, '') LIKE ? ESCAPE '\\' OR r.received_on LIKE ? ESCAPE '\\'
          ${amountOrDay("r.amount_cents", "r.received_on", amount, digits)}
       LIMIT 200`,
    )
      .bind(...searchBinds(5, like, amount, digits))
      .all<{ id: string; day: string; amount_cents: number; note: string; label: string; method: string | null; account_id: string; account_name: string | null }>(),
    db.prepare(
      `SELECT id, lent_on AS day, amount_cents, note, person_name AS label
       FROM receivables
       WHERE note LIKE ? ESCAPE '\\' OR person_name LIKE ? ESCAPE '\\' OR lent_on LIKE ? ESCAPE '\\'
          ${amountOrDay("amount_cents", "lent_on", amount, digits)}
       LIMIT 100`,
    )
      .bind(...searchBinds(3, like, amount, digits))
      .all<{ id: string; day: string; amount_cents: number; note: string; label: string }>(),
    db.prepare(
      `SELECT id, borrowed_on AS day, amount_cents, note, person_name AS label
       FROM payables
       WHERE note LIKE ? ESCAPE '\\' OR person_name LIKE ? ESCAPE '\\' OR borrowed_on LIKE ? ESCAPE '\\'
          ${amountOrDay("amount_cents", "borrowed_on", amount, digits)}
       LIMIT 100`,
    )
      .bind(...searchBinds(3, like, amount, digits))
      .all<{ id: string; day: string; amount_cents: number; note: string; label: string }>(),
    db.prepare(
      `SELECT e.id, e.moved_on AS day, e.amount_cents, e.note, e.kind, f.name AS label, acct.name AS account_name
       FROM fund_entries e
       JOIN mutual_funds f ON f.id = e.fund_id
       LEFT JOIN accounts acct ON acct.id = e.account_id
       WHERE e.note LIKE ? ESCAPE '\\' OR f.name LIKE ? ESCAPE '\\' OR COALESCE(acct.name, '') LIKE ? ESCAPE '\\'
          OR e.kind LIKE ? ESCAPE '\\' OR e.moved_on LIKE ? ESCAPE '\\'
          ${amountOrDay("e.amount_cents", "e.moved_on", amount, digits)}
       LIMIT 100`,
    )
      .bind(...searchBinds(5, like, amount, digits))
      .all<{ id: string; day: string; amount_cents: number; note: string; kind: "buy" | "sell"; label: string; account_name: string | null }>(),
  ]);

  const asked = query.toLowerCase();
  const boughtWord = asked.length >= 3 && ("bought".startsWith(asked) || "sold".startsWith(asked));
  const hits = keepHits(query, [
    ...expenses.results.map((row) => ({
      kind: "expense" as const,
      id: row.id,
      day: row.day,
      amountCents: numberOf(row.amount_cents),
      label: row.label,
      note: row.note,
      meta: payMeta(row.method, row.account_id, row.account_name),
      link: focusLink("/books/expenses", row.id, row.day),
      score: 0,
    })),
    ...revenues.results.map((row) => ({
      kind: "income" as const,
      id: row.id,
      day: row.day,
      amountCents: numberOf(row.amount_cents),
      label: row.label,
      note: row.note,
      meta: payMeta(row.method, row.account_id, row.account_name),
      link: focusLink("/books/revenue", row.id, row.day),
      score: 0,
    })),
    ...lent.results.map((row) => ({
      kind: "owed" as const,
      id: row.id,
      day: row.day,
      amountCents: numberOf(row.amount_cents),
      label: row.label,
      note: row.note,
      meta: "Lent",
      link: focusLink("/books/receivables", row.id),
      score: 0,
    })),
    ...borrowed.results.map((row) => ({
      kind: "owe" as const,
      id: row.id,
      day: row.day,
      amountCents: numberOf(row.amount_cents),
      label: row.label,
      note: row.note,
      meta: "Borrowed",
      link: focusLink("/books/payables", row.id),
      score: 0,
    })),
    ...funds.results.map((row) => ({
      kind: "fund" as const,
      id: row.id,
      day: row.day,
      amountCents: numberOf(row.amount_cents),
      label: row.label,
      note: row.note,
      meta: [row.kind === "buy" ? "Bought" : "Sold", row.account_name].filter(Boolean).join(" · "),
      link: "/books/investments",
      score: 0,
    })),
  ]);

  // "bought" / "sold" are not stored as those words, so kind LIKE only matches buy/sell.
  if (boughtWord && funds.results.length === 0) {
    const kind = "bought".includes(query.toLowerCase()) ? "buy" : "sell";
    const { results } = await db.prepare(
      `SELECT e.id, e.moved_on AS day, e.amount_cents, e.note, e.kind, f.name AS label, acct.name AS account_name
       FROM fund_entries e
       JOIN mutual_funds f ON f.id = e.fund_id
       LEFT JOIN accounts acct ON acct.id = e.account_id
       WHERE e.kind = ?
       LIMIT 100`,
    ).bind(kind).all<{ id: string; day: string; amount_cents: number; note: string; kind: "buy" | "sell"; label: string; account_name: string | null }>();
    hits.push(...keepHits(query, results.map((row) => ({
      kind: "fund" as const,
      id: row.id,
      day: row.day,
      amountCents: numberOf(row.amount_cents),
      label: row.label,
      note: row.note,
      meta: [row.kind === "buy" ? "Bought" : "Sold", row.account_name].filter(Boolean).join(" · "),
      link: "/books/investments",
      score: 0,
    }))));
    hits.sort((a, b) => b.score - a.score || (a.day < b.day ? 1 : a.day > b.day ? -1 : 0));
  }

  return { hits: hits.slice(0, 100), total: hits.length };
}

async function grouped(db: BookDb, sql: string, start: string, end: string): Promise<Line[]> {
  const { results } = await db.prepare(sql).bind(start, end).all<{ name: string; total_cents: number }>();
  return results.map((row) => ({ name: row.name, totalCents: numberOf(row.total_cents) }));
}

async function sheetBetween(db: BookDb, start: string, end: string) {
  const movesPromise = spreadMoves(db);
  const [came, went, categories, income, funds] = await Promise.all([
    db.prepare("SELECT COALESCE(SUM(amount_cents), 0) AS total FROM revenues WHERE received_on >= ? AND received_on < ?").bind(start, end).first<{ total: number }>(),
    db.prepare("SELECT COALESCE(SUM(amount_cents), 0) AS total FROM expenses WHERE spent_on >= ? AND spent_on < ?").bind(start, end).first<{ total: number }>(),
    grouped(
      db,
      `SELECT c.name AS name, COALESCE(SUM(e.amount_cents), 0) AS total_cents
       FROM expenses e JOIN expense_categories c ON c.id = e.category_id
       WHERE e.spent_on >= ? AND e.spent_on < ?
       GROUP BY c.id ORDER BY total_cents DESC, c.name`,
      start,
      end,
    ),
    grouped(
      db,
      `SELECT c.name AS name, COALESCE(SUM(r.amount_cents), 0) AS total_cents
       FROM revenues r JOIN revenue_components c ON c.id = r.component_id
       WHERE r.received_on >= ? AND r.received_on < ?
       GROUP BY c.id ORDER BY total_cents DESC, c.name`,
      start,
      end,
    ),
    db.prepare(
      `SELECT f.name AS name, e.kind AS kind, COALESCE(SUM(e.amount_cents), 0) AS total_cents
       FROM fund_entries e JOIN mutual_funds f ON f.id = e.fund_id
       WHERE e.moved_on >= ? AND e.moved_on < ?
       GROUP BY f.id, e.kind ORDER BY f.name, e.kind`,
    )
      .bind(start, end)
      .all<{ name: string; kind: "buy" | "sell"; total_cents: number }>(),
  ]);
  const moves = await movesPromise;
  const fromMonth = start.slice(0, 7);
  const toMonth = `${end.slice(0, 7)}`;
  const lastMonth = end.endsWith("-01") ? shiftMonth(end.slice(0, 7), -1) : toMonth;
  const cameInCents = numberOf(came?.total);
  const wentOutCents = numberOf(went?.total) + moves.filter((move) => move.month >= fromMonth && move.month <= lastMonth).reduce((sum, move) => sum + move.cents, 0);
  const bought = funds.results.filter((row) => row.kind === "buy").map((row) => ({ name: row.name, totalCents: numberOf(row.total_cents) }));
  const sold = funds.results.filter((row) => row.kind === "sell").map((row) => ({ name: row.name, totalCents: numberOf(row.total_cents) }));
  return {
    cameInCents,
    wentOutCents,
    keptCents: cameInCents - wentOutCents,
    byCategory: moveCategories(categories, moves, fromMonth, lastMonth),
    byIncome: income,
    bought,
    sold,
    boughtCents: bought.reduce((sum, row) => sum + row.totalCents, 0),
    soldCents: sold.reduce((sum, row) => sum + row.totalCents, 0),
  };
}

function parseYear(value: string | undefined): number {
  if (!value || !/^\d{4}$/.test(value)) throw new InputError("Choose a year.");
  const year = Number(value);
  if (year < 1900 || year > 2100) throw new InputError("Choose a year.");
  return year;
}

export function registerPocket(app: Hono<AppEnv>): void {
  app.get("/api/overview", async (c) => c.json(await overviewOf(c.get("db"))));

  app.get("/api/day-totals", async (c) => {
    const from = optionalDay(c.req.query("from"));
    const to = optionalDay(c.req.query("to"));
    if (from && to && from > to) throw new InputError("The start date is after the end date.");
    const [out, incoming] = await Promise.all([
      dayTotals(c.get("db"), "expenses", "spent_on", from, to),
      dayTotals(c.get("db"), "revenues", "received_on", from, to),
    ]);
    return c.json({ out, in: incoming });
  });

  app.get("/api/search", async (c) => c.json(await searchBooks(c.get("db"), c.req.query("q") ?? "")));

  app.get("/api/pocket-sheet", async (c) => {
    const yearRaw = c.req.query("year");
    if (yearRaw) {
      const year = parseYear(yearRaw);
      const start = `${year}-01-01`;
      const end = `${year + 1}-01-01`;
      const sheet = await sheetBetween(c.get("db"), start, end);
      const moves = await spreadMoves(c.get("db"));
      const months = [];
      for (let month = 1; month <= 12; month += 1) {
        const key = `${year}-${String(month).padStart(2, "0")}`;
        const monthStart = `${key}-01`;
        const monthEnd = `${shiftMonth(key, 1)}-01`;
        const [came, went] = await Promise.all([
          c.get("db").prepare("SELECT COALESCE(SUM(amount_cents), 0) AS total FROM revenues WHERE received_on >= ? AND received_on < ?").bind(monthStart, monthEnd).first<{ total: number }>(),
          c.get("db").prepare("SELECT COALESCE(SUM(amount_cents), 0) AS total FROM expenses WHERE spent_on >= ? AND spent_on < ?").bind(monthStart, monthEnd).first<{ total: number }>(),
        ]);
        const cameInCents = numberOf(came?.total);
        const wentOutCents = numberOf(went?.total) + moves.filter((move) => move.month === key).reduce((sum, move) => sum + move.cents, 0);
        months.push({ month: key, cameInCents, wentOutCents, keptCents: cameInCents - wentOutCents });
      }
      return c.json({ year, months, ...sheet });
    }
    const requested = c.req.query("month");
    const month = requested ? parseMonth(requested) : istToday().slice(0, 7);
    const sheet = await sheetBetween(c.get("db"), `${month}-01`, `${shiftMonth(month, 1)}-01`);
    return c.json({ month, ...sheet });
  });
}

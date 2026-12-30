import { InputError } from "./errors";
import { istToday } from "./reports";
import { moveCategories, spreadMoves } from "./spread";
import type { BookDb } from "./types";

const CLOSED_LINE = "This was a change in a closed month.";
const RECEIPT_ATTENTION_PAISE = 500_000;

export type AttentionItem = {
  kind: "expense" | "investment" | "revenue";
  reason: "review" | "receipt";
  id: string;
  amountCents: number;
  date: string;
  label: string;
  note: string;
};

export type PartnerPosition = {
  name: string;
  investedCents: number;
  shareCents: number | null;
};

type AttentionRow = {
  kind: string;
  reason: string;
  id: string;
  amount_cents: number;
  day: string;
  label: string;
  note: string;
};

type MoneyRow = { name: string; total_cents: number };

type FlagRow = {
  kind: string;
  id: string;
  amount_cents: number;
  day: string;
  label: string;
  note: string;
};

function numberOf(value: unknown): number {
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) ? parsed : 0;
}

export function istMonth(date = new Date()): string {
  return istToday(date).slice(0, 7);
}

export function shiftMonth(month: string, delta: number): string {
  const year = Number(month.slice(0, 4));
  const mon = Number(month.slice(5, 7));
  const shifted = new Date(Date.UTC(year, mon - 1 + delta, 1));
  return `${shifted.getUTCFullYear()}-${String(shifted.getUTCMonth() + 1).padStart(2, "0")}`;
}

export function parseMonth(value: unknown): string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}$/.test(value)) throw new InputError("Choose a month.");
  const year = Number(value.slice(0, 4));
  const month = Number(value.slice(5, 7));
  if (month < 1 || month > 12 || year < 1900 || year > 2100) throw new InputError("Choose a month.");
  return value;
}

export function repeatIds(value: unknown): string[] {
  if (!Array.isArray(value) || value.length === 0) throw new InputError("Choose at least one expense to repeat.");
  if (value.length > 100) throw new InputError("Repeat up to 100 expenses at a time.");
  const ids: string[] = [];
  for (const item of value) {
    if (typeof item !== "string") throw new InputError("Choose at least one expense to repeat.");
    const id = item.trim();
    if (id.length < 1 || id.length > 80 || ids.includes(id)) {
      if (id.length < 1 || id.length > 80) throw new InputError("Choose at least one expense to repeat.");
      continue;
    }
    ids.push(id);
  }
  if (ids.length === 0) throw new InputError("Choose at least one expense to repeat.");
  return ids;
}

function repeatOn(sourceDay: string, today: string): string {
  const day = Number(sourceDay.slice(8, 10));
  const year = Number(today.slice(0, 4));
  const month = Number(today.slice(5, 7));
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  if (day >= 1 && day <= lastDay) return `${today.slice(0, 7)}-${String(day).padStart(2, "0")}`;
  return today;
}

function roundedShare(part: number, total: number, kept: number): number {
  if (total <= 0) return 0;
  const product = BigInt(Math.trunc(part)) * BigInt(Math.trunc(kept));
  const divisor = BigInt(Math.trunc(total));
  const negative = product < 0n;
  const magnitude = negative ? -product : product;
  const rounded = (magnitude + divisor / 2n) / divisor;
  return Number(negative ? -rounded : rounded);
}

export function partnerShares(investors: { name: string; totalCents: number }[], keptCents: number): PartnerPosition[] {
  const total = investors.reduce((sum, row) => sum + row.totalCents, 0);
  return investors
    .filter((row) => row.totalCents > 0)
    .map((row) => ({
      name: row.name,
      investedCents: row.totalCents,
      shareCents: total > 0 ? roundedShare(row.totalCents, total, keptCents) : null,
    }));
}

function kindOf(value: string): AttentionItem["kind"] {
  if (value === "investment" || value === "revenue") return value;
  return "expense";
}

export async function closedMonthList(db: BookDb): Promise<string[]> {
  const { results } = await db.prepare("SELECT month FROM month_closes WHERE is_closed = 1 ORDER BY month").all<{ month: string }>();
  return results.map((row) => row.month);
}

export async function withClosedMonth(db: BookDb, detail: string | null, dates: string[]): Promise<string | null> {
  if (!detail) return null;
  const months = [...new Set(dates.map((date) => date.slice(0, 7)).filter((month) => /^\d{4}-\d{2}$/.test(month)))];
  if (months.length === 0) return detail;
  const marks = months.map(() => "?").join(", ");
  const row = await db.prepare(`SELECT month FROM month_closes WHERE is_closed = 1 AND month IN (${marks}) LIMIT 1`).bind(...months).first();
  if (!row) return detail;
  return `${detail}\n${CLOSED_LINE}`;
}

export async function setMonthClosed(db: BookDb, month: string, isClosed: boolean, actorName: string): Promise<void> {
  const existing = await db.prepare("SELECT month FROM month_closes WHERE month = ?").bind(month).first();
  if (!isClosed) {
    if (existing) await db.prepare("UPDATE month_closes SET is_closed = 0 WHERE month = ?").bind(month).run();
    return;
  }
  const closedAt = new Date().toISOString();
  if (existing) {
    await db.prepare("UPDATE month_closes SET closed_by_name = ?, closed_at = ?, is_closed = 1 WHERE month = ?").bind(actorName, closedAt, month).run();
    return;
  }
  await db.prepare("INSERT INTO month_closes (month, closed_by_name, closed_at, is_closed) VALUES (?, ?, ?, 1)").bind(month, actorName, closedAt).run();
}

export async function attentionItems(db: BookDb): Promise<AttentionItem[]> {
  const { results } = await db
    .prepare(
      `SELECT kind, reason, id, amount_cents, day, label, note FROM (
         SELECT 'expense' AS kind, 'review' AS reason, e.id AS id, e.amount_cents AS amount_cents, e.spent_on AS day, c.name AS label, e.note AS note
         FROM expenses e
         JOIN expense_categories c ON c.id = e.category_id
         WHERE e.needs_review = 1
         UNION ALL
         SELECT 'investment', 'review', i.id, i.amount_cents, i.invested_on, i.investor_name, i.note
         FROM investments i
         WHERE i.needs_review = 1
         UNION ALL
         SELECT 'revenue', 'review', r.id, r.amount_cents, r.received_on, c.name, r.note
         FROM revenues r
         JOIN revenue_components c ON c.id = r.component_id
         WHERE r.needs_review = 1
         UNION ALL
         SELECT 'expense', 'receipt', e.id, e.amount_cents, e.spent_on, c.name, e.note
         FROM expenses e
         JOIN expense_categories c ON c.id = e.category_id
         WHERE e.amount_cents >= ? AND (e.receipt_key IS NULL OR e.receipt_key = '')
       )
       ORDER BY day DESC, reason DESC, label COLLATE NOCASE`,
    )
    .bind(RECEIPT_ATTENTION_PAISE)
    .all<AttentionRow>();
  return results.map((row) => ({
    kind: kindOf(row.kind),
    reason: row.reason === "receipt" ? "receipt" : "review",
    id: row.id,
    amountCents: numberOf(row.amount_cents),
    date: row.day,
    label: row.label,
    note: row.note ?? "",
  }));
}

function moneyRows(rows: MoneyRow[]): { name: string; totalCents: number }[] {
  return rows.map((row) => ({ name: row.name, totalCents: numberOf(row.total_cents) }));
}

export async function buildMonthSheet(db: BookDb, month: string) {
  const start = `${month}-01`;
  const end = `${shiftMonth(month, 1)}-01`;
  const movesPromise = spreadMoves(db);
  const [revenue, expenses, close, categories, funds, flagged, unlocked, missingReceipts] = await Promise.all([
    db.prepare("SELECT COALESCE(SUM(amount_cents), 0) AS total FROM revenues WHERE received_on >= ? AND received_on < ?").bind(start, end).first<{ total: number }>(),
    db.prepare("SELECT COALESCE(SUM(amount_cents), 0) AS total FROM expenses WHERE spent_on >= ? AND spent_on < ?").bind(start, end).first<{ total: number }>(),
    db.prepare("SELECT is_closed FROM month_closes WHERE month = ?").bind(month).first<{ is_closed: number }>(),
    db
      .prepare(
        `SELECT c.name AS name, COALESCE(SUM(e.amount_cents), 0) AS total_cents
         FROM expense_categories c
         LEFT JOIN expenses e ON e.category_id = c.id AND e.spent_on >= ? AND e.spent_on < ?
         GROUP BY c.id
         HAVING COALESCE(SUM(e.amount_cents), 0) > 0
         ORDER BY total_cents DESC, c.name`,
      )
      .bind(start, end)
      .all<MoneyRow>(),
    db
      .prepare(
        `SELECT f.name AS name, COALESCE(SUM(e.amount_cents), 0) AS total_cents
         FROM fund_entries e JOIN mutual_funds f ON f.id = e.fund_id
         WHERE e.kind = 'buy' AND e.moved_on >= ? AND e.moved_on < ?
         GROUP BY f.id
         ORDER BY total_cents DESC, f.name`,
      )
      .bind(start, end)
      .all<MoneyRow>(),
    db
      .prepare(
        `SELECT kind, id, amount_cents, day, label, note FROM (
           SELECT 'expense' AS kind, e.id AS id, e.amount_cents AS amount_cents, e.spent_on AS day, c.name AS label, e.note AS note
           FROM expenses e
           JOIN expense_categories c ON c.id = e.category_id
           WHERE e.needs_review = 1 AND e.spent_on >= ? AND e.spent_on < ?
           UNION ALL
           SELECT 'investment', i.id, i.amount_cents, i.invested_on, i.investor_name, i.note
           FROM investments i
           WHERE i.needs_review = 1 AND i.invested_on >= ? AND i.invested_on < ?
           UNION ALL
           SELECT 'revenue', r.id, r.amount_cents, r.received_on, c.name, r.note
           FROM revenues r
           JOIN revenue_components c ON c.id = r.component_id
           WHERE r.needs_review = 1 AND r.received_on >= ? AND r.received_on < ?
         )
         ORDER BY day, kind, label COLLATE NOCASE`,
      )
      .bind(start, end, start, end, start, end)
      .all<FlagRow>(),
    db.prepare(
      `SELECT COUNT(*) AS n FROM (
         SELECT id FROM expenses WHERE spent_on >= ? AND spent_on < ? AND locked = 0
         UNION ALL
         SELECT id FROM revenues WHERE received_on >= ? AND received_on < ? AND locked = 0
       )`,
    ).bind(start, end, start, end).first<{ n: number }>(),
    db.prepare(
      `SELECT COUNT(*) AS n FROM expenses
       WHERE spent_on >= ? AND spent_on < ? AND amount_cents >= 500000
         AND (receipt_name IS NULL OR receipt_name = '')
         AND NOT EXISTS (SELECT 1 FROM extra_receipts r WHERE r.entity_kind = 'expense' AND r.entity_id = expenses.id)`,
    ).bind(start, end).first<{ n: number }>().catch(() => ({ n: 0 })),
  ]);
  const moves = await movesPromise;
  const cameInCents = numberOf(revenue?.total);
  const spentCents = numberOf(expenses?.total);
  const wentOutCents = spentCents + moves.filter((move) => move.month === month).reduce((sum, move) => sum + move.cents, 0);
  return {
    month,
    cameInCents,
    wentOutCents,
    keptCents: cameInCents - wentOutCents,
    byCategory: moveCategories(moneyRows(categories.results), moves, month, month),
    funds: moneyRows(funds.results),
    flagged: flagged.results.map((row) => ({
      kind: kindOf(row.kind),
      id: row.id,
      amountCents: numberOf(row.amount_cents),
      date: row.day,
      label: row.label,
      note: row.note ?? "",
    })),
    isClosed: Number(close?.is_closed) === 1,
    open: {
      unlocked: numberOf(unlocked?.n),
      missingReceipts: numberOf(missingReceipts?.n),
      reviews: flagged.results.length,
    },
  };
}

type RepeatSource = {
  id: string;
  category_id: string;
  payment_method_id: string | null;
  account_id: string | null;
  amount_cents: number;
  spent_on: string;
  note: string;
};

export async function repeatLastMonthExpenses(db: BookDb, actor: { id: string; name: string }, ids: string[]): Promise<number> {
  const today = istToday();
  const current = today.slice(0, 7);
  const last = shiftMonth(current, -1);
  const marks = ids.map(() => "?").join(", ");
  const { results } = await db
    .prepare(
      `SELECT id, category_id, payment_method_id, account_id, amount_cents, spent_on, note
       FROM expenses
       WHERE id IN (${marks}) AND spent_on >= ? AND spent_on < ?`,
    )
    .bind(...ids, `${last}-01`, `${current}-01`)
    .all<RepeatSource>();
  if (results.length !== ids.length) throw new InputError("Those expenses are not all from last month.");
  const byId = new Map(results.map((row) => [row.id, row]));
  const createdAt = new Date().toISOString();
  const detail = `Repeated from ${last}.`;
  const statements: D1PreparedStatement[] = [];
  for (const id of ids) {
    const source = byId.get(id);
    if (!source) throw new InputError("Those expenses are not all from last month.");
    const nextId = crypto.randomUUID();
    statements.push(
      db
        .prepare(
          `INSERT INTO expenses (id, category_id, payment_method_id, account_id, amount_cents, spent_on, note, entered_by, created_at, needs_review)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`,
        )
        .bind(
          nextId,
          source.category_id,
          source.payment_method_id,
          source.account_id ?? null,
          numberOf(source.amount_cents),
          repeatOn(source.spent_on, today),
          source.note,
          actor.id,
          createdAt,
        ),
    );
    statements.push(
      db
        .prepare("INSERT INTO activity (id, entity_kind, entity_id, actor_name, action, detail, created_at) VALUES (?, 'expense', ?, ?, 'created', ?, ?)")
        .bind(crypto.randomUUID(), nextId, actor.name, detail, createdAt),
    );
  }
  await db.batch(statements);
  return ids.length;
}

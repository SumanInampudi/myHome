import type { Hono } from "hono";
import { logsByEntity } from "./activity";
import { istStartUtc, numberOf, optionalDay } from "./db";
import { InputError } from "./errors";
import { closedMonthList, istMonth, parseMonth, shiftMonth } from "./months";
import { addDays, csvText, mondayOf, rupeesPlain, slashDate } from "./pure";
import { receiptColumnsSql, receiptsOf, type ReceiptColumns } from "./receipts";
import { istToday } from "./reports";
import type { AppEnv, BookDb } from "./types";

type Kind = "expense" | "investment" | "revenue";

function kindOf(value: unknown): Kind {
  return value === "investment" || value === "revenue" ? value : "expense";
}

function receiptCells(origin: string, book: string, row: Record<string, string | number | null>): [string, string] {
  const receipts = receiptsOf(row as unknown as ReceiptColumns);
  return [
    receipts.map((receipt) => receipt.name).join("; "),
    receipts.map((receipt) => `${origin}/api/${book}/${row.id}/receipt?file=${encodeURIComponent(receipt.id)}`).join(" "),
  ];
}

export function registerBooks(app: Hono<AppEnv>) {
  app.get("/api/receipt-wall", async (c) => {
    const requested = c.req.query("month");
    const month = requested ? parseMonth(requested) : istMonth();
    const start = `${month}-01`;
    const end = `${shiftMonth(month, 1)}-01`;
    const db = c.get("db");
    const [tiles, months] = await Promise.all([
      db
        .prepare(
          `SELECT kind, id, amount_cents, day, label, note, receipt_key, receipt_name, receipt_type, receipt_size, extra_receipts FROM (
             SELECT 'expense' AS kind, e.id AS id, e.amount_cents AS amount_cents, e.spent_on AS day, c.name AS label, e.note AS note,
               ${receiptColumnsSql("e", "expense")}, e.created_at AS created_at
             FROM expenses e JOIN expense_categories c ON c.id = e.category_id
             WHERE e.spent_on >= ? AND e.spent_on < ?
             UNION ALL
             SELECT 'investment', i.id, i.amount_cents, i.invested_on, i.investor_name, i.note, ${receiptColumnsSql("i", "investment")}, i.created_at
             FROM investments i
             WHERE i.invested_on >= ? AND i.invested_on < ?
           )
           ORDER BY day DESC, created_at DESC`,
        )
        .bind(start, end, start, end)
        .all<ReceiptColumns & {
          kind: string;
          id: string;
          amount_cents: number;
          day: string;
          label: string;
          note: string;
        }>(),
      db
        .prepare(
          `SELECT DISTINCT month FROM (
             SELECT substr(spent_on, 1, 7) AS month FROM expenses
             UNION SELECT substr(invested_on, 1, 7) FROM investments
           ) ORDER BY month DESC`,
        )
        .all<{ month: string }>(),
    ]);
    return c.json({
      month,
      months: months.results.map((row) => row.month),
      tiles: tiles.results.map((row) => ({
        kind: kindOf(row.kind),
        id: row.id,
        amountCents: numberOf(row.amount_cents),
        date: row.day,
        label: row.label,
        note: row.note ?? "",
        receiptName: row.receipt_name,
        receiptType: row.receipt_type,
        receipts: receiptsOf(row),
      })),
    });
  });

  app.get("/api/review-count", async (c) => {
    const row = await c.get("db").prepare("SELECT COUNT(*) AS n FROM expenses WHERE needs_review = 1").first<{ n: number }>();
    return c.json({ expenses: numberOf(row?.n) });
  });

  app.get("/api/review-queue", async (c) => {
    const db = c.get("db");
    const [rows, expenseLogs, investmentLogs, revenueLogs, closedMonths] = await Promise.all([
      db
        .prepare(
          `SELECT kind, id, amount_cents, day, label, note, entered_by_name, receipt_key, receipt_name, receipt_type, receipt_size, extra_receipts FROM (
             SELECT 'expense' AS kind, e.id AS id, e.amount_cents AS amount_cents, e.spent_on AS day, c.name AS label, e.note AS note,
               u.name AS entered_by_name, ${receiptColumnsSql("e", "expense")}
             FROM expenses e JOIN expense_categories c ON c.id = e.category_id JOIN users u ON u.id = e.entered_by
             WHERE e.needs_review = 1
             UNION ALL
             SELECT 'investment', i.id, i.amount_cents, i.invested_on, i.investor_name, i.note, u.name, ${receiptColumnsSql("i", "investment")}
             FROM investments i JOIN users u ON u.id = i.entered_by
             WHERE i.needs_review = 1
             UNION ALL
             SELECT 'revenue', r.id, r.amount_cents, r.received_on, c.name, r.note, u.name, NULL, NULL, NULL, NULL, NULL
             FROM revenues r JOIN revenue_components c ON c.id = r.component_id JOIN users u ON u.id = r.entered_by
             WHERE r.needs_review = 1
           )
           ORDER BY day ASC, kind`,
        )
        .all<ReceiptColumns & {
          kind: string;
          id: string;
          amount_cents: number;
          day: string;
          label: string;
          note: string;
          entered_by_name: string;
        }>(),
      logsByEntity(db, "expense"),
      logsByEntity(db, "investment"),
      logsByEntity(db, "revenue"),
      closedMonthList(db),
    ]);
    const logs = { expense: expenseLogs, investment: investmentLogs, revenue: revenueLogs };
    return c.json({
      closedMonths,
      items: rows.results.map((row) => {
        const kind = kindOf(row.kind);
        return {
          kind,
          id: row.id,
          amountCents: numberOf(row.amount_cents),
          date: row.day,
          label: row.label,
          note: row.note ?? "",
          enteredByName: row.entered_by_name,
          receiptName: row.receipt_name,
          receipts: receiptsOf(row),
          log: logs[kind].get(row.id) ?? [],
        };
      }),
    });
  });

  app.get("/api/export/:book", async (c) => {
    const book = c.req.param("book");
    const from = optionalDay(c.req.query("from"));
    const to = optionalDay(c.req.query("to"));
    if (from && to && from > to) throw new InputError("The start date is after the end date.");
    const origin = new URL(c.req.url).origin;
    const rows: (string | number | null)[][] = [];
    const range = (column: string) => {
      const clauses: string[] = [];
      const binds: string[] = [];
      if (from) {
        clauses.push(`${column} >= ?`);
        binds.push(from);
      }
      if (to) {
        clauses.push(`${column} <= ?`);
        binds.push(to);
      }
      return { sql: clauses.length ? `WHERE ${clauses.join(" AND ")}` : "", binds };
    };
    if (book === "expenses") {
      const filter = range("e.spent_on");
      const { results } = await c.get("db").prepare(
        `SELECT e.id, e.spent_on, c.name AS category_name, e.amount_cents, pm.name AS payment_method_name, e.note, ${receiptColumnsSql("e", "expense")}, u.name AS entered_by_name, e.needs_review
         FROM expenses e JOIN expense_categories c ON c.id = e.category_id
         LEFT JOIN payment_methods pm ON pm.id = e.payment_method_id
         JOIN users u ON u.id = e.entered_by
         ${filter.sql} ORDER BY e.spent_on, e.created_at`,
      )
        .bind(...filter.binds)
        .all<Record<string, string | number | null>>();
      rows.push(["Date", "Type", "Amount (INR)", "Payment", "Note", "Receipt file", "Receipt link", "Entered by", "Needs review"]);
      for (const row of results) {
        rows.push([
          slashDate(String(row.spent_on)),
          row.category_name,
          rupeesPlain(numberOf(row.amount_cents)),
          String(row.payment_method_name ?? ""),
          row.note ?? "",
          ...receiptCells(origin, "expenses", row),
          row.entered_by_name,
          Number(row.needs_review) === 1 ? "Yes" : "",
        ]);
      }
    } else if (book === "investments") {
      const filter = range("i.invested_on");
      const { results } = await c.get("db").prepare(
        `SELECT i.id, i.invested_on, i.investor_name, i.amount_cents, i.note, ${receiptColumnsSql("i", "investment")}, u.name AS entered_by_name, i.needs_review
         FROM investments i JOIN users u ON u.id = i.entered_by
         ${filter.sql} ORDER BY i.invested_on, i.created_at`,
      )
        .bind(...filter.binds)
        .all<Record<string, string | number | null>>();
      rows.push(["Date", "Investor", "Amount (INR)", "Note", "Receipt file", "Receipt link", "Entered by", "Needs review"]);
      for (const row of results) {
        rows.push([
          slashDate(String(row.invested_on)),
          row.investor_name,
          rupeesPlain(numberOf(row.amount_cents)),
          row.note ?? "",
          ...receiptCells(origin, "investments", row),
          row.entered_by_name,
          Number(row.needs_review) === 1 ? "Yes" : "",
        ]);
      }
    } else if (book === "revenues") {
      const filter = range("r.received_on");
      const { results } = await c.get("db").prepare(
        `SELECT r.received_on, c.name AS component_name, r.amount_cents, r.note, u.name AS entered_by_name, r.needs_review
         FROM revenues r JOIN revenue_components c ON c.id = r.component_id JOIN users u ON u.id = r.entered_by
         ${filter.sql} ORDER BY r.received_on, r.created_at`,
      )
        .bind(...filter.binds)
        .all<Record<string, string | number | null>>();
      rows.push(["Date", "Component", "Amount (INR)", "Note", "Entered by", "Needs review"]);
      for (const row of results) {
        rows.push([
          slashDate(String(row.received_on)),
          row.component_name,
          rupeesPlain(numberOf(row.amount_cents)),
          row.note ?? "",
          row.entered_by_name,
          Number(row.needs_review) === 1 ? "Yes" : "",
        ]);
      }
    } else {
      throw new InputError("Choose expenses, investments, or revenues.", 404);
    }
    const filename = `evleaf-${book}-${from ?? "start"}-to-${to ?? istToday()}.csv`;
    return new Response(csvText(rows), {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Cache-Control": "no-store",
      },
    });
  });

  app.get("/api/digest", async (c) => {
    const requested = optionalDay(c.req.query("week"));
    return c.json(await buildDigest(c.get("db"), mondayOf(requested ?? istToday())));
  });
}

type DigestAction = "added" | "edited" | "note" | "flagged" | "cleared" | "receipt";

function actionOf(action: string, detail: string): DigestAction {
  if (action === "created") return "added";
  if (detail.startsWith("Note:")) return "note";
  if (detail.includes("Review: Clear → Needs review")) return "flagged";
  if (detail.includes("Review: Needs review → Clear")) return "cleared";
  if (detail.startsWith("Receipt")) return "receipt";
  return "edited";
}

export async function buildDigest(db: BookDb, weekStart: string) {
  const weekEnd = addDays(weekStart, 7);
  const startUtc = istStartUtc(weekStart);
  const endUtc = istStartUtc(weekEnd);
  const [activity, expenses, revenues, investments, settlements, bills, calls, charging] = await Promise.all([
    db
      .prepare(
        `SELECT a.actor_name, a.entity_kind, a.entity_id, a.action, a.detail, a.created_at,
           COALESCE(e.amount_cents, i.amount_cents, r.amount_cents) AS amount_cents,
           COALESCE(ec.name, i.investor_name, rc.name) AS label
         FROM activity a
         LEFT JOIN expenses e ON a.entity_kind = 'expense' AND e.id = a.entity_id
         LEFT JOIN expense_categories ec ON ec.id = e.category_id
         LEFT JOIN investments i ON a.entity_kind = 'investment' AND i.id = a.entity_id
         LEFT JOIN revenues r ON a.entity_kind = 'revenue' AND r.id = a.entity_id
         LEFT JOIN revenue_components rc ON rc.id = r.component_id
         WHERE a.created_at >= ? AND a.created_at < ?
         ORDER BY a.created_at DESC`,
      )
      .bind(startUtc, endUtc)
      .all<{ actor_name: string; entity_kind: string; entity_id: string; action: string; detail: string; created_at: string; amount_cents: number | null; label: string | null }>(),
    db.prepare("SELECT COALESCE(SUM(amount_cents), 0) AS total, COUNT(*) AS n FROM expenses WHERE spent_on >= ? AND spent_on < ?").bind(weekStart, weekEnd).first<{ total: number; n: number }>(),
    db.prepare("SELECT COALESCE(SUM(amount_cents), 0) AS total, COUNT(*) AS n FROM revenues WHERE received_on >= ? AND received_on < ?").bind(weekStart, weekEnd).first<{ total: number; n: number }>(),
    db.prepare("SELECT COALESCE(SUM(amount_cents), 0) AS total, COUNT(*) AS n FROM investments WHERE invested_on >= ? AND invested_on < ?").bind(weekStart, weekEnd).first<{ total: number; n: number }>(),
    db
      .prepare("SELECT from_name, to_name, amount_cents, settled_on, entered_by_name FROM settlements WHERE settled_on >= ? AND settled_on < ? ORDER BY settled_on DESC")
      .bind(weekStart, weekEnd)
      .all<{ from_name: string | null; to_name: string; amount_cents: number; settled_on: string; entered_by_name: string }>(),
    db
      .prepare(
        `SELECT b.name, p.month, p.paid_on, p.paid_by_name, e.amount_cents
         FROM bill_payments p JOIN bills b ON b.id = p.bill_id LEFT JOIN expenses e ON e.id = p.expense_id
         WHERE p.paid_on >= ? AND p.paid_on < ? ORDER BY p.paid_on DESC`,
      )
      .bind(weekStart, weekEnd)
      .all<{ name: string; month: string; paid_on: string; paid_by_name: string; amount_cents: number | null }>(),
    db
      .prepare(
        `SELECT k.title, s.partner_name, s.amount_cents, s.paid_on
         FROM capital_call_shares s JOIN capital_calls k ON k.id = s.call_id
         WHERE s.paid_on >= ? AND s.paid_on < ? ORDER BY s.paid_on DESC`,
      )
      .bind(weekStart, weekEnd)
      .all<{ title: string; partner_name: string; amount_cents: number; paid_on: string }>(),
    db
      .prepare("SELECT COUNT(*) AS n, COALESCE(SUM(energy_wh), 0) AS wh, COALESCE(SUM(amount_cents), 0) AS total FROM charge_sessions WHERE session_on >= ? AND session_on < ?")
      .bind(weekStart, weekEnd)
      .first<{ n: number; wh: number; total: number }>(),
  ]);

  type Person = { name: string; added: number; edited: number; notes: number; flagged: number; cleared: number; receipts: number; addedCents: number };
  const people = new Map<string, Person>();
  const events = activity.results.map((row) => {
    const action = actionOf(row.action, row.detail);
    const person = people.get(row.actor_name) ?? { name: row.actor_name, added: 0, edited: 0, notes: 0, flagged: 0, cleared: 0, receipts: 0, addedCents: 0 };
    if (action === "added") {
      person.added += 1;
      person.addedCents += numberOf(row.amount_cents);
    } else if (action === "note") person.notes += 1;
    else if (action === "flagged") person.flagged += 1;
    else if (action === "cleared") person.cleared += 1;
    else if (action === "receipt") person.receipts += 1;
    else person.edited += 1;
    people.set(row.actor_name, person);
    return {
      at: row.created_at,
      actorName: row.actor_name,
      kind: kindOf(row.entity_kind),
      id: row.entity_id,
      action,
      label: row.label ?? "",
      amountCents: row.amount_cents == null ? null : numberOf(row.amount_cents),
      detail: row.detail,
    };
  });
  const flaggedCount = events.filter((event) => event.action === "flagged").length;
  const clearedCount = events.filter((event) => event.action === "cleared").length;
  return {
    weekStart,
    weekEnd: addDays(weekStart, 6),
    totals: {
      expensesCents: numberOf(expenses?.total),
      expenseCount: numberOf(expenses?.n),
      revenueCents: numberOf(revenues?.total),
      revenueCount: numberOf(revenues?.n),
      investedCents: numberOf(investments?.total),
      investmentCount: numberOf(investments?.n),
      flagged: flaggedCount,
      cleared: clearedCount,
      changes: events.length,
    },
    people: [...people.values()].sort((a, b) => b.added + b.edited - (a.added + a.edited) || a.name.localeCompare(b.name)),
    events: events.slice(0, 80),
    settlements: settlements.results.map((row) => ({
      fromName: row.from_name,
      toName: row.to_name,
      amountCents: numberOf(row.amount_cents),
      settledOn: row.settled_on,
      enteredByName: row.entered_by_name,
    })),
    billsPaid: bills.results.map((row) => ({
      name: row.name,
      month: row.month,
      paidOn: row.paid_on,
      paidByName: row.paid_by_name,
      amountCents: numberOf(row.amount_cents),
    })),
    callsPaid: calls.results.map((row) => ({ title: row.title, partnerName: row.partner_name, amountCents: numberOf(row.amount_cents), paidOn: row.paid_on })),
    charging: { sessions: numberOf(charging?.n), energyWh: numberOf(charging?.wh), amountCents: numberOf(charging?.total) },
  };
}

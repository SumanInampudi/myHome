import type { Hono } from "hono";
import { InputError } from "./errors";
import { istToday } from "./reports";
import type { AppEnv, BookDb } from "./types";
import { day, jsonObject, moneyCents, noteOf } from "./validate";

const OPENING_ID = "current";

type OpeningRow = {
  opening_on: string;
  bank_cents: number;
  cash_cents: number;
};

type MovementRow = {
  id: string;
  moved_on: string;
  kind: "withdraw" | "deposit";
  amount_cents: number;
  note: string;
  locked: number;
  created_at: string;
};

type CashActivity = {
  id: string;
  kind: "withdraw" | "deposit" | "expense" | "revenue" | "borrowed" | "repaid";
  on: string;
  amountCents: number;
  title: string;
  note: string;
  locked: boolean;
  createdAt: string;
};

function zeroOrMoney(value: unknown, label: string): number {
  if (value === undefined || value === null) return 0;
  const text = String(value).trim();
  if (!text || text === "0" || text === "0.0" || text === "0.00") return 0;
  try {
    return moneyCents(text);
  } catch {
    throw new InputError(`Enter ${label} in rupees and paise, like 125.50.`);
  }
}

function kindOf(value: unknown): "withdraw" | "deposit" {
  if (value === "withdraw" || value === "deposit") return value;
  throw new InputError("Choose withdraw or deposit.");
}

async function snapshot(db: BookDb) {
  const opening = await db
    .prepare("SELECT opening_on, bank_cents, cash_cents FROM cash_openings WHERE id = ?")
    .bind(OPENING_ID)
    .first<OpeningRow>();
  const from = opening?.opening_on ?? "0000-01-01";

  const [movements, cashSpent, otherSpent, cashRevenue, bankRevenue, repaidPrincipal, allExpenses, borrowedBank, borrowedCash, paidBank, paidCash, cashExpenses, cashIncomes, cashBorrowed, cashRepaid] = await Promise.all([
    db.prepare(
      `SELECT id, moved_on, kind, amount_cents, note, COALESCE(locked, 0) AS locked, created_at
       FROM cash_movements
       WHERE moved_on >= ?
       ORDER BY moved_on DESC, created_at DESC`,
    )
      .bind(from)
      .all<MovementRow>(),
    db.prepare(
      `SELECT COALESCE(SUM(e.amount_cents), 0) AS total
       FROM expenses e
       LEFT JOIN payment_methods pm ON pm.id = e.payment_method_id
       WHERE e.spent_on >= ?
         AND lower(COALESCE(pm.name, '')) LIKE '%cash%'`,
    )
      .bind(from)
      .first<{ total: number }>(),
    db.prepare(
      `SELECT COALESCE(SUM(e.amount_cents), 0) AS total
       FROM expenses e
       LEFT JOIN payment_methods pm ON pm.id = e.payment_method_id
       WHERE e.spent_on >= ?
         AND lower(COALESCE(pm.name, '')) NOT LIKE '%cash%'`,
    )
      .bind(from)
      .first<{ total: number }>(),
    db.prepare(
      `SELECT COALESCE(SUM(r.amount_cents), 0) AS total
       FROM revenues r
       LEFT JOIN payment_methods pm ON pm.id = r.payment_method_id
       WHERE r.received_on >= ?
         AND lower(COALESCE(pm.name, '')) LIKE '%cash%'`,
    )
      .bind(from)
      .first<{ total: number }>(),
    db.prepare(
      `SELECT COALESCE(SUM(r.amount_cents), 0) AS total
       FROM revenues r
       LEFT JOIN payment_methods pm ON pm.id = r.payment_method_id
       WHERE r.received_on >= ?
         AND lower(COALESCE(pm.name, '')) NOT LIKE '%cash%'`,
    )
      .bind(from)
      .first<{ total: number }>(),
    db.prepare("SELECT COALESCE(SUM(amount_cents), 0) AS total FROM receivable_payments WHERE paid_on >= ?")
      .bind(from)
      .first<{ total: number }>(),
    db.prepare("SELECT COALESCE(SUM(amount_cents), 0) AS total FROM expenses").first<{ total: number }>(),
    db.prepare(
      "SELECT COALESCE(SUM(amount_cents), 0) AS total FROM payables WHERE borrowed_on >= ? AND COALESCE(received_as, 'bank') != 'cash'",
    )
      .bind(from)
      .first<{ total: number }>(),
    db.prepare(
      "SELECT COALESCE(SUM(amount_cents), 0) AS total FROM payables WHERE borrowed_on >= ? AND received_as = 'cash'",
    )
      .bind(from)
      .first<{ total: number }>(),
    db.prepare(
      "SELECT COALESCE(SUM(amount_cents), 0) AS total FROM payable_payments WHERE paid_on >= ? AND COALESCE(paid_from, 'bank') != 'cash'",
    )
      .bind(from)
      .first<{ total: number }>(),
    db.prepare(
      "SELECT COALESCE(SUM(amount_cents), 0) AS total FROM payable_payments WHERE paid_on >= ? AND paid_from = 'cash'",
    )
      .bind(from)
      .first<{ total: number }>(),
    db.prepare(
      `SELECT e.id, e.spent_on, e.amount_cents, e.note, e.created_at, c.name AS category_name
       FROM expenses e
       JOIN expense_categories c ON c.id = e.category_id
       LEFT JOIN payment_methods pm ON pm.id = e.payment_method_id
       WHERE e.spent_on >= ?
         AND lower(COALESCE(pm.name, '')) LIKE '%cash%'
       ORDER BY e.spent_on DESC, e.created_at DESC`,
    )
      .bind(from)
      .all<{ id: string; spent_on: string; amount_cents: number; note: string; created_at: string; category_name: string }>(),
    db.prepare(
      `SELECT r.id, r.received_on, r.amount_cents, r.note, r.created_at, c.name AS component_name
       FROM revenues r
       JOIN revenue_components c ON c.id = r.component_id
       LEFT JOIN payment_methods pm ON pm.id = r.payment_method_id
       WHERE r.received_on >= ?
         AND lower(COALESCE(pm.name, '')) LIKE '%cash%'
       ORDER BY r.received_on DESC, r.created_at DESC`,
    )
      .bind(from)
      .all<{ id: string; received_on: string; amount_cents: number; note: string; created_at: string; component_name: string }>(),
    db.prepare(
      `SELECT id, person_name, borrowed_on, amount_cents, note, created_at
       FROM payables
       WHERE borrowed_on >= ? AND received_as = 'cash'
       ORDER BY borrowed_on DESC, created_at DESC`,
    )
      .bind(from)
      .all<{ id: string; person_name: string; borrowed_on: string; amount_cents: number; note: string; created_at: string }>(),
    db.prepare(
      `SELECT p.id, p.paid_on, p.amount_cents, p.note, p.created_at, b.person_name
       FROM payable_payments p
       JOIN payables b ON b.id = p.payable_id
       WHERE p.paid_on >= ? AND p.paid_from = 'cash' AND p.amount_cents > 0
       ORDER BY p.paid_on DESC, p.created_at DESC`,
    )
      .bind(from)
      .all<{ id: string; paid_on: string; amount_cents: number; note: string; created_at: string; person_name: string }>(),
  ]);

  let withdrawnCents = 0;
  let depositedCents = 0;
  const entries = movements.results.map((row) => {
    if (row.kind === "withdraw") withdrawnCents += row.amount_cents;
    else depositedCents += row.amount_cents;
    return {
      id: row.id,
      movedOn: row.moved_on,
      kind: row.kind,
      amountCents: row.amount_cents,
      note: row.note,
      locked: Number(row.locked) === 1,
    };
  });

  const cashSpentCents = Number(cashSpent?.total ?? 0);
  const otherSpentCents = Number(otherSpent?.total ?? 0);
  const cashRevenueCents = Number(cashRevenue?.total ?? 0);
  const bankRevenueCents = Number(bankRevenue?.total ?? 0);
  const repaidCents = Number(repaidPrincipal?.total ?? 0);
  const openingBank = opening?.bank_cents ?? 0;
  const openingCash = opening?.cash_cents ?? 0;

  const borrowedBankCents = Number(borrowedBank?.total ?? 0);
  const borrowedCashCents = Number(borrowedCash?.total ?? 0);
  const paidBankCents = Number(paidBank?.total ?? 0);
  const paidCashCents = Number(paidCash?.total ?? 0);

  const cashCents =
    openingCash + cashRevenueCents + borrowedCashCents + withdrawnCents - depositedCents - cashSpentCents - paidCashCents;
  const bankCents =
    openingBank +
    bankRevenueCents +
    repaidCents +
    borrowedBankCents -
    otherSpentCents -
    withdrawnCents +
    depositedCents -
    paidBankCents;

  return {
    today: istToday(),
    opening: opening
      ? { openingOn: opening.opening_on, bankCents: opening.bank_cents, cashCents: opening.cash_cents }
      : null,
    cashCents,
    bankCents,
    cashSpentCents,
    expensesCents: Number(allExpenses?.total ?? 0),
    withdrawnCents,
    depositedCents,
    entries,
    activity: cashActivity(entries, movements.results, cashExpenses.results, cashIncomes.results, cashBorrowed.results, cashRepaid.results),
  };
}

function cashActivity(
  entries: { id: string; movedOn: string; kind: "withdraw" | "deposit"; amountCents: number; note: string; locked: boolean }[],
  movements: MovementRow[],
  expenses: { id: string; spent_on: string; amount_cents: number; note: string; created_at: string; category_name: string }[],
  revenues: { id: string; received_on: string; amount_cents: number; note: string; created_at: string; component_name: string }[],
  borrowed: { id: string; person_name: string; borrowed_on: string; amount_cents: number; note: string; created_at: string }[],
  repaid: { id: string; paid_on: string; amount_cents: number; note: string; created_at: string; person_name: string }[],
): CashActivity[] {
  const created = new Map(movements.map((row) => [row.id, row.created_at]));
  const rows: CashActivity[] = [
    ...entries.map((entry) => ({
      id: entry.id,
      kind: entry.kind,
      on: entry.movedOn,
      amountCents: entry.amountCents,
      title: entry.kind === "withdraw" ? "Withdrawn" : "Deposited to bank",
      note: entry.note,
      locked: entry.locked,
      createdAt: created.get(entry.id) ?? "",
    })),
    ...expenses.map((row) => ({
      id: row.id,
      kind: "expense" as const,
      on: row.spent_on,
      amountCents: row.amount_cents,
      title: row.category_name,
      note: row.note,
      locked: false,
      createdAt: row.created_at,
    })),
    ...revenues.map((row) => ({
      id: row.id,
      kind: "revenue" as const,
      on: row.received_on,
      amountCents: row.amount_cents,
      title: row.component_name,
      note: row.note,
      locked: false,
      createdAt: row.created_at,
    })),
    ...borrowed.map((row) => ({
      id: row.id,
      kind: "borrowed" as const,
      on: row.borrowed_on,
      amountCents: row.amount_cents,
      title: `Borrowed from ${row.person_name}`,
      note: row.note,
      locked: false,
      createdAt: row.created_at,
    })),
    ...repaid.map((row) => ({
      id: row.id,
      kind: "repaid" as const,
      on: row.paid_on,
      amountCents: row.amount_cents,
      title: `Paid ${row.person_name}`,
      note: row.note,
      locked: false,
      createdAt: row.created_at,
    })),
  ];
  return rows.sort((a, b) => b.on.localeCompare(a.on) || b.createdAt.localeCompare(a.createdAt));
}

export function registerCash(app: Hono<AppEnv>): void {
  app.get("/api/cash", async (c) => c.json(await snapshot(c.get("db"))));

  app.put("/api/cash/opening", async (c) => {
    const body = await jsonObject(c.req.raw);
    const openingOn = day(body.openingOn, "opening date");
    const bank = zeroOrMoney(body.bank, "the bank balance");
    const cash = zeroOrMoney(body.cash, "the cash balance");
    const now = new Date().toISOString();
    await c.get("db").prepare(
      `INSERT INTO cash_openings (id, opening_on, bank_cents, cash_cents, updated_at)
       VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET opening_on = excluded.opening_on, bank_cents = excluded.bank_cents, cash_cents = excluded.cash_cents, updated_at = excluded.updated_at`,
    )
      .bind(OPENING_ID, openingOn, bank, cash, now)
      .run();
    return c.json(await snapshot(c.get("db")));
  });

  app.post("/api/cash/movements", async (c) => {
    const body = await jsonObject(c.req.raw);
    const kind = kindOf(body.kind);
    const movedOn = day(body.movedOn, kind === "withdraw" ? "withdrawal date" : "deposit date");
    const amount = moneyCents(body.amount);
    const note = noteOf(body.note);
    const user = c.get("user");
    const id = crypto.randomUUID();
    await c.get("db").prepare(
      `INSERT INTO cash_movements (id, moved_on, kind, amount_cents, note, locked, created_by, created_at)
       VALUES (?, ?, ?, ?, ?, 0, ?, ?)`,
    )
      .bind(id, movedOn, kind, amount, note, user.id, new Date().toISOString())
      .run();
    return c.json({ id }, 201);
  });

  app.patch("/api/cash/movements/:id", async (c) => {
    const id = c.req.param("id");
    const existing = await c.get("db").prepare("SELECT id, COALESCE(locked, 0) AS locked FROM cash_movements WHERE id = ?")
      .bind(id)
      .first<{ id: string; locked: number }>();
    if (!existing) throw new InputError("That cash entry was not found.", 404);
    if (Number(existing.locked) === 1) throw new InputError("That cash entry is locked and cannot be changed.");

    const body = await jsonObject(c.req.raw);
    const kind = kindOf(body.kind);
    const movedOn = day(body.movedOn, kind === "withdraw" ? "withdrawal date" : "deposit date");
    const amount = moneyCents(body.amount);
    const note = noteOf(body.note);
    await c.get("db").prepare("UPDATE cash_movements SET moved_on = ?, kind = ?, amount_cents = ?, note = ? WHERE id = ?")
      .bind(movedOn, kind, amount, note, id)
      .run();
    return c.json({ id });
  });

  app.post("/api/cash/movements/:id/lock", async (c) => {
    const id = c.req.param("id");
    const res = await c.get("db").prepare("UPDATE cash_movements SET locked = 1 WHERE id = ?").bind(id).run();
    if (!res.meta.changes) throw new InputError("That cash entry was not found.", 404);
    return c.json({ id, locked: true });
  });
}

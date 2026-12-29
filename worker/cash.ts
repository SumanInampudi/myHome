import type { Hono } from "hono";
import { accountBalances, CASH_ACCOUNT, entryAccountSql, MAIN_BANK, mustAccount } from "./accounts";
import { InputError } from "./errors";
import { istToday } from "./reports";
import type { AppEnv, BookDb } from "./types";
import { day, jsonObject, moneyCents, noteOf } from "./validate";

type MovementRow = {
  id: string;
  moved_on: string;
  from_account: string;
  to_account: string;
  amount_cents: number;
  note: string;
  locked: number;
  created_at: string;
};

type EntryRow = { id: string; on_day: string; amount_cents: number; note: string; created_at: string; title: string };

type CashActivity = {
  id: string;
  kind: "move" | "expense" | "revenue" | "borrowed" | "repaid" | "received" | "lent" | "invested" | "redeemed";
  on: string;
  amountCents: number;
  inflow: boolean;
  title: string;
  note: string;
  locked: boolean;
  createdAt: string;
};

async function snapshot(db: BookDb, requested: string | undefined) {
  const { openingOn, accounts } = await accountBalances(db);
  const selected = accounts.find((account) => account.id === requested) ?? accounts.find((account) => account.id === CASH_ACCOUNT) ?? accounts[0];
  const from = openingOn ?? "0000-01-01";
  const accountId = selected?.id ?? CASH_ACCOUNT;
  const names = new Map(accounts.map((account) => [account.id, account.name]));
  const nameOf = (id: string) => names.get(id) ?? "Removed account";
  const cards = new Set(accounts.filter((account) => account.kind === "card").map((account) => account.id));

  const [movements, cashSpent, allExpenses, expenses, revenues, borrowed, repaid, received, lent, invested, redeemed] = await Promise.all([
    db.prepare(
      `SELECT id, moved_on, from_account, to_account, amount_cents, note, COALESCE(locked, 0) AS locked, created_at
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
       WHERE e.spent_on >= ? AND ${entryAccountSql("e", "pm")} = ?`,
    )
      .bind(from, CASH_ACCOUNT)
      .first<{ total: number }>(),
    db.prepare("SELECT COALESCE(SUM(amount_cents), 0) AS total FROM expenses").first<{ total: number }>(),
    db.prepare(
      `SELECT e.id, e.spent_on AS on_day, e.amount_cents, e.note, e.created_at, c.name AS title
       FROM expenses e
       JOIN expense_categories c ON c.id = e.category_id
       LEFT JOIN payment_methods pm ON pm.id = e.payment_method_id
       WHERE e.spent_on >= ? AND ${entryAccountSql("e", "pm")} = ?`,
    )
      .bind(from, accountId)
      .all<EntryRow>(),
    db.prepare(
      `SELECT r.id, r.received_on AS on_day, r.amount_cents, r.note, r.created_at, c.name AS title
       FROM revenues r
       JOIN revenue_components c ON c.id = r.component_id
       LEFT JOIN payment_methods pm ON pm.id = r.payment_method_id
       WHERE r.received_on >= ? AND ${entryAccountSql("r", "pm")} = ?`,
    )
      .bind(from, accountId)
      .all<EntryRow>(),
    db.prepare(
      `SELECT id, borrowed_on AS on_day, amount_cents, note, created_at, 'Borrowed from ' || person_name AS title
       FROM payables
       WHERE borrowed_on >= ? AND COALESCE(received_as, '${MAIN_BANK}') = ?`,
    )
      .bind(from, accountId)
      .all<EntryRow>(),
    db.prepare(
      `SELECT p.id, p.paid_on AS on_day, p.amount_cents, p.note, p.created_at, 'Paid ' || b.person_name AS title
       FROM payable_payments p
       JOIN payables b ON b.id = p.payable_id
       WHERE p.paid_on >= ? AND COALESCE(p.paid_from, '${MAIN_BANK}') = ? AND p.amount_cents > 0`,
    )
      .bind(from, accountId)
      .all<EntryRow>(),
    db.prepare(
      `SELECT p.id, p.paid_on AS on_day, p.amount_cents, p.note, p.created_at, 'Repaid by ' || r.person_name AS title
       FROM receivable_payments p
       JOIN receivables r ON r.id = p.receivable_id
       WHERE p.paid_on >= ? AND COALESCE(p.account_id, '${MAIN_BANK}') = ? AND p.amount_cents > 0`,
    )
      .bind(from, accountId)
      .all<EntryRow>(),
    db.prepare(
      `SELECT id, lent_on AS on_day, amount_cents, note, created_at, 'Lent to ' || person_name AS title
       FROM receivables
       WHERE lent_on >= ? AND lent_from = ?`,
    )
      .bind(from, accountId)
      .all<EntryRow>(),
    db.prepare(
      `SELECT e.id, e.moved_on AS on_day, e.amount_cents, e.note, e.created_at, 'Invested in ' || f.name AS title
       FROM fund_entries e
       JOIN mutual_funds f ON f.id = e.fund_id
       WHERE e.kind = 'buy' AND e.moved_on >= ? AND e.account_id = ?`,
    )
      .bind(from, accountId)
      .all<EntryRow>(),
    db.prepare(
      `SELECT e.id, e.moved_on AS on_day, e.amount_cents, e.note, e.created_at, 'Sold ' || f.name AS title
       FROM fund_entries e
       JOIN mutual_funds f ON f.id = e.fund_id
       WHERE e.kind = 'sell' AND e.moved_on >= ? AND e.account_id = ?`,
    )
      .bind(from, accountId)
      .all<EntryRow>(),
  ]);

  let withdrawnCents = 0;
  let depositedCents = 0;
  const entries = movements.results.map((row) => {
    if (row.to_account === CASH_ACCOUNT) withdrawnCents += row.amount_cents;
    if (row.from_account === CASH_ACCOUNT) depositedCents += row.amount_cents;
    return {
      id: row.id,
      movedOn: row.moved_on,
      fromAccount: row.from_account,
      toAccount: row.to_account,
      amountCents: row.amount_cents,
      note: row.note,
      locked: Number(row.locked) === 1,
    };
  });

  const rows = (list: EntryRow[], kind: CashActivity["kind"], inflow: boolean): CashActivity[] =>
    list.map((row) => ({
      id: row.id,
      kind,
      on: row.on_day,
      amountCents: row.amount_cents,
      inflow,
      title: row.title,
      note: row.note,
      locked: false,
      createdAt: row.created_at,
    }));
  const moves: CashActivity[] = movements.results
    .filter((row) => row.from_account === accountId || row.to_account === accountId)
    .map((row) => {
      const inflow = row.to_account === accountId;
      return {
        id: row.id,
        kind: "move",
        on: row.moved_on,
        amountCents: row.amount_cents,
        inflow,
        title: cards.has(row.to_account)
          ? inflow ? `Paid from ${nameOf(row.from_account)}` : `Paid ${nameOf(row.to_account)}`
          : cards.has(row.from_account)
            ? inflow ? `Cash advance from ${nameOf(row.from_account)}` : `Cash advance to ${nameOf(row.to_account)}`
            : inflow ? `From ${nameOf(row.from_account)}` : `To ${nameOf(row.to_account)}`,
        note: row.note,
        locked: Number(row.locked) === 1,
        createdAt: row.created_at,
      };
    });
  const activity = [
    ...moves,
    ...rows(expenses.results, "expense", false),
    ...rows(revenues.results, "revenue", true),
    ...rows(borrowed.results, "borrowed", true),
    ...rows(repaid.results, "repaid", false),
    ...rows(received.results, "received", true),
    ...rows(lent.results, "lent", false),
    ...rows(invested.results, "invested", false),
    ...rows(redeemed.results, "redeemed", true),
  ].sort((a, b) => b.on.localeCompare(a.on) || b.createdAt.localeCompare(a.createdAt));

  const cashCents = accounts.filter((account) => account.kind === "cash").reduce((sum, account) => sum + account.balanceCents, 0);
  const bankCents = accounts.filter((account) => account.kind === "bank").reduce((sum, account) => sum + account.balanceCents, 0);

  return {
    today: istToday(),
    opening: openingOn
      ? {
          openingOn,
          bankCents: accounts.filter((account) => account.kind === "bank").reduce((sum, account) => sum + account.openingCents, 0),
          cashCents: accounts.filter((account) => account.kind === "cash").reduce((sum, account) => sum + account.openingCents, 0),
        }
      : null,
    accounts,
    account: accountId,
    cashCents,
    bankCents,
    cashSpentCents: Number(cashSpent?.total ?? 0),
    expensesCents: Number(allExpenses?.total ?? 0),
    withdrawnCents,
    depositedCents,
    entries,
    activity,
  };
}

async function readMove(db: BookDb, body: Record<string, unknown>) {
  const legacy = body.kind === "withdraw" ? [MAIN_BANK, CASH_ACCOUNT] : body.kind === "deposit" ? [CASH_ACCOUNT, MAIN_BANK] : [];
  const fromAccount = await mustAccount(db, body.fromAccount ?? legacy[0], "where the money came from", "", true);
  const toAccount = await mustAccount(db, body.toAccount ?? legacy[1], "where the money went", "", true);
  if (fromAccount.id === toAccount.id) throw new InputError("Choose two different accounts.");
  return {
    fromAccount: fromAccount.id,
    toAccount: toAccount.id,
    kind: toAccount.kind === "cash" ? "withdraw" : "deposit",
    movedOn: day(body.movedOn, "transfer date"),
    amount: moneyCents(body.amount),
    note: noteOf(body.note),
  };
}

export function registerCash(app: Hono<AppEnv>): void {
  app.get("/api/cash", async (c) => c.json(await snapshot(c.get("db"), c.req.query("account"))));

  app.post("/api/cash/movements", async (c) => {
    const move = await readMove(c.get("db"), await jsonObject(c.req.raw));
    const user = c.get("user");
    const id = crypto.randomUUID();
    await c.get("db").prepare(
      `INSERT INTO cash_movements (id, moved_on, kind, from_account, to_account, amount_cents, note, locked, created_by, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`,
    )
      .bind(id, move.movedOn, move.kind, move.fromAccount, move.toAccount, move.amount, move.note, user.id, new Date().toISOString())
      .run();
    return c.json({ id }, 201);
  });

  app.patch("/api/cash/movements/:id", async (c) => {
    const id = c.req.param("id");
    const existing = await c.get("db").prepare("SELECT id, COALESCE(locked, 0) AS locked FROM cash_movements WHERE id = ?")
      .bind(id)
      .first<{ id: string; locked: number }>();
    if (!existing) throw new InputError("That transfer was not found.", 404);
    if (Number(existing.locked) === 1) throw new InputError("That transfer is locked and cannot be changed.");

    const move = await readMove(c.get("db"), await jsonObject(c.req.raw));
    await c.get("db").prepare("UPDATE cash_movements SET moved_on = ?, kind = ?, from_account = ?, to_account = ?, amount_cents = ?, note = ? WHERE id = ?")
      .bind(move.movedOn, move.kind, move.fromAccount, move.toAccount, move.amount, move.note, id)
      .run();
    return c.json({ id });
  });

  app.post("/api/cash/movements/:id/lock", async (c) => {
    const id = c.req.param("id");
    const res = await c.get("db").prepare("UPDATE cash_movements SET locked = 1 WHERE id = ?").bind(id).run();
    if (!res.meta.changes) throw new InputError("That transfer was not found.", 404);
    return c.json({ id, locked: true });
  });
}

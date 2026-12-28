import type { Hono } from "hono";
import { rupees } from "./activity";
import { InputError } from "./errors";
import type { AppEnv, BookDb } from "./types";
import { day, jsonObject, labelName, moneyCents } from "./validate";

export const CASH_ACCOUNT = "cash";
export const MAIN_BANK = "bank";
const OPENING_ID = "current";

export type AccountKind = "cash" | "bank";

type AccountRow = {
  id: string;
  name: string;
  kind: AccountKind;
  opening_cents: number;
  sort_order: number;
};

export type Account = {
  id: string;
  name: string;
  kind: AccountKind;
  openingCents: number;
  balanceCents: number;
};

/** Entries saved before accounts existed have no account_id: a cash payment method meant Cash, anything else the first bank. */
export function entryAccountSql(row: string, method: string): string {
  return `COALESCE(${row}.account_id, CASE WHEN lower(COALESCE(${method}.name, '')) LIKE '%cash%' THEN '${CASH_ACCOUNT}' ELSE '${MAIN_BANK}' END)`;
}

export async function listAccountRows(db: BookDb): Promise<AccountRow[]> {
  const { results } = await db
    .prepare(
      `SELECT id, name, kind, opening_cents, sort_order FROM accounts
       ORDER BY CASE kind WHEN 'cash' THEN 0 ELSE 1 END, sort_order, created_at`,
    )
    .all<AccountRow>();
  return results;
}

export async function openingDay(db: BookDb): Promise<string | null> {
  const row = await db.prepare("SELECT opening_on FROM cash_openings WHERE id = ?").bind(OPENING_ID).first<{ opening_on: string }>();
  return row?.opening_on ?? null;
}

export async function accountBalances(db: BookDb): Promise<{ openingOn: string | null; accounts: Account[] }> {
  const [rows, openingOn] = await Promise.all([listAccountRows(db), openingDay(db)]);
  const from = openingOn ?? "0000-01-01";
  const sums = [
    `SELECT ${entryAccountSql("e", "pm")} AS account, -SUM(e.amount_cents) AS total
       FROM expenses e LEFT JOIN payment_methods pm ON pm.id = e.payment_method_id
       WHERE e.spent_on >= ? GROUP BY account`,
    `SELECT ${entryAccountSql("r", "pm")} AS account, SUM(r.amount_cents) AS total
       FROM revenues r LEFT JOIN payment_methods pm ON pm.id = r.payment_method_id
       WHERE r.received_on >= ? GROUP BY account`,
    `SELECT COALESCE(received_as, '${MAIN_BANK}') AS account, SUM(amount_cents) AS total FROM payables WHERE borrowed_on >= ? GROUP BY account`,
    `SELECT COALESCE(paid_from, '${MAIN_BANK}') AS account, -SUM(amount_cents) AS total FROM payable_payments WHERE paid_on >= ? GROUP BY account`,
    `SELECT COALESCE(account_id, '${MAIN_BANK}') AS account, SUM(amount_cents) AS total FROM receivable_payments WHERE paid_on >= ? GROUP BY account`,
    `SELECT lent_from AS account, -SUM(amount_cents) AS total FROM receivables WHERE lent_on >= ? AND lent_from IS NOT NULL GROUP BY account`,
    `SELECT to_account AS account, SUM(amount_cents) AS total FROM cash_movements WHERE moved_on >= ? GROUP BY account`,
    `SELECT from_account AS account, -SUM(amount_cents) AS total FROM cash_movements WHERE moved_on >= ? GROUP BY account`,
    `SELECT account_id AS account, -SUM(amount_cents) AS total FROM fund_entries WHERE kind = 'buy' AND account_id IS NOT NULL AND moved_on >= ? GROUP BY account`,
    `SELECT account_id AS account, SUM(amount_cents) AS total FROM fund_entries WHERE kind = 'sell' AND account_id IS NOT NULL AND moved_on >= ? GROUP BY account`,
  ];
  const groups = await Promise.all(sums.map((sql) => db.prepare(sql).bind(from).all<{ account: string; total: number }>()));
  const moved = new Map<string, number>();
  for (const group of groups) {
    for (const row of group.results) moved.set(row.account, (moved.get(row.account) ?? 0) + (Number(row.total) || 0));
  }
  return {
    openingOn,
    accounts: rows.map((row) => ({
      id: row.id,
      name: row.name,
      kind: row.kind,
      openingCents: Number(row.opening_cents) || 0,
      balanceCents: (Number(row.opening_cents) || 0) + (moved.get(row.id) ?? 0),
    })),
  };
}

export async function mustAccount(db: BookDb, raw: unknown, label: string, fallback = MAIN_BANK): Promise<{ id: string; name: string; kind: AccountKind }> {
  const id = typeof raw === "string" && raw.trim() ? raw.trim() : fallback;
  const row = await db.prepare("SELECT id, name, kind FROM accounts WHERE id = ?").bind(id).first<{ id: string; name: string; kind: AccountKind }>();
  if (!row) throw new InputError(`Choose ${label}.`);
  return row;
}

/** A cash payment method always means Cash. Any other method needs a bank, the first bank when none was picked. */
export async function accountForMethod(db: BookDb, methodName: string, raw: unknown): Promise<string> {
  if (methodName.toLowerCase().includes("cash")) return CASH_ACCOUNT;
  const account = await mustAccount(db, raw, "which bank");
  return account.kind === "bank" ? account.id : MAIN_BANK;
}

async function entriesIn(db: BookDb, id: string): Promise<number> {
  const row = await db
    .prepare(
      `SELECT (SELECT COUNT(*) FROM expenses WHERE account_id = ?)
            + (SELECT COUNT(*) FROM revenues WHERE account_id = ?)
            + (SELECT COUNT(*) FROM payables WHERE received_as = ?)
            + (SELECT COUNT(*) FROM payable_payments WHERE paid_from = ?)
            + (SELECT COUNT(*) FROM receivable_payments WHERE account_id = ?)
            + (SELECT COUNT(*) FROM receivables WHERE lent_from = ?)
            + (SELECT COUNT(*) FROM cash_movements WHERE from_account = ? OR to_account = ?)
            + (SELECT COUNT(*) FROM fund_entries WHERE account_id = ?) AS n`,
    )
    .bind(id, id, id, id, id, id, id, id, id)
    .first<{ n: number }>();
  return Number(row?.n ?? 0);
}

function openingOf(value: unknown): number {
  if (value === undefined || value === null) return 0;
  const text = String(value).trim();
  if (!text || /^0+(\.0+)?$/.test(text)) return 0;
  try {
    return moneyCents(text);
  } catch {
    throw new InputError("Enter opening balances in rupees and paise, like 125.50.");
  }
}

export function registerAccounts(app: Hono<AppEnv>): void {
  app.get("/api/accounts", async (c) => c.json(await accountBalances(c.get("db"))));

  app.put("/api/accounts", async (c) => {
    const db = c.get("db");
    const body = await jsonObject(c.req.raw);
    const openingOn = day(body.openingOn, "opening date");
    if (!Array.isArray(body.accounts)) throw new InputError("List the accounts to save.");
    const existing = await listAccountRows(db);
    const byId = new Map(existing.map((row) => [row.id, row]));
    const seen = new Set<string>();
    const names = new Set<string>();
    const now = new Date().toISOString();
    let nextSort = existing.reduce((max, row) => Math.max(max, Number(row.sort_order) || 0), 0) + 1;
    const statements: D1PreparedStatement[] = [];
    const openings = new Map<string, number>();

    for (const item of body.accounts as unknown[]) {
      if (!item || typeof item !== "object") throw new InputError("List the accounts to save.");
      const input = item as Record<string, unknown>;
      const name = labelName(input.name, "account name");
      const key = name.toLowerCase();
      if (names.has(key)) throw new InputError(`There are two accounts named ${name}.`);
      names.add(key);
      const opening = openingOf(input.opening);
      const id = typeof input.id === "string" && input.id ? input.id : "";
      if (id) {
        if (!byId.has(id)) throw new InputError("That account is no longer here. Refresh and try again.", 404);
        seen.add(id);
        openings.set(id, opening);
        statements.push(db.prepare("UPDATE accounts SET name = ?, opening_cents = ? WHERE id = ?").bind(name, opening, id));
      } else {
        statements.push(
          db
            .prepare("INSERT INTO accounts (id, name, kind, opening_cents, sort_order, created_at) VALUES (?, ?, 'bank', ?, ?, ?)")
            .bind(crypto.randomUUID(), name, opening, nextSort, now),
        );
        nextSort += 1;
      }
    }

    const removing = existing.filter((row) => !seen.has(row.id));
    const balances = removing.length ? new Map((await accountBalances(db)).accounts.map((account) => [account.id, account.balanceCents])) : null;
    for (const row of removing) {
      if (row.id === CASH_ACCOUNT || row.id === MAIN_BANK) throw new InputError(`${row.name} can't be removed.`);
      const balance = balances?.get(row.id) ?? 0;
      if (balance !== 0) {
        throw new InputError(`${row.name} still has ${rupees(balance)}. Move it to another account first, then remove ${row.name}.`);
      }
      if ((await entriesIn(db, row.id)) > 0) throw new InputError(`${row.name} has past entries, so it stays to keep that history.`);
      statements.push(db.prepare("DELETE FROM accounts WHERE id = ?").bind(row.id));
    }

    statements.push(
      db
        .prepare(
          `INSERT INTO cash_openings (id, opening_on, bank_cents, cash_cents, updated_at)
           VALUES (?, ?, ?, ?, ?)
           ON CONFLICT(id) DO UPDATE SET opening_on = excluded.opening_on, bank_cents = excluded.bank_cents, cash_cents = excluded.cash_cents, updated_at = excluded.updated_at`,
        )
        .bind(OPENING_ID, openingOn, openings.get(MAIN_BANK) ?? 0, openings.get(CASH_ACCOUNT) ?? 0, now),
    );
    await db.batch(statements);
    return c.json(await accountBalances(db));
  });
}

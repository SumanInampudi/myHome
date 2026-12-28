import type { Hono } from "hono";
import { mustAccount, openingDay } from "./accounts";
import { InputError } from "./errors";
import type { AppEnv, BookDb } from "./types";
import { day, isUnique, jsonObject, moneyCents, noteOf, personName } from "./validate";

type FundRow = { id: string; name: string };
type EntryRow = {
  id: string;
  fund_id: string;
  kind: "buy" | "sell";
  moved_on: string;
  amount_cents: number;
  cost_cents: number;
  account_id: string | null;
  buy_id: string | null;
  note: string;
  locked: number;
  created_at: string;
};

function soldFrom(entries: EntryRow[], buyId: string, exceptId?: string): number {
  return entries
    .filter((row) => row.kind === "sell" && row.buy_id === buyId && row.id !== exceptId)
    .reduce((sum, row) => sum + row.cost_cents, 0);
}

async function listFunds(db: BookDb) {
  const openingOn = await openingDay(db);
  const [funds, entries, accounts] = await Promise.all([
    db.prepare("SELECT id, name FROM mutual_funds ORDER BY name").all<FundRow>(),
    db.prepare(
      `SELECT id, fund_id, kind, moved_on, amount_cents, cost_cents, account_id, buy_id, note, COALESCE(locked, 0) AS locked, created_at
       FROM fund_entries
       ORDER BY moved_on DESC, created_at DESC`,
    ).all<EntryRow>(),
    db.prepare("SELECT id, name FROM accounts").all<{ id: string; name: string }>(),
  ]);
  const names = new Map(accounts.results.map((row) => [row.id, row.name]));
  const byFund = new Map<string, EntryRow[]>();
  for (const row of entries.results) {
    const list = byFund.get(row.fund_id) ?? [];
    list.push(row);
    byFund.set(row.fund_id, list);
  }
  const list = funds.results.map((fund) => {
    const rows = byFund.get(fund.id) ?? [];
    const entriesOut = rows.map((row) => {
      const soldCents = row.kind === "buy" ? soldFrom(rows, row.id) : 0;
      return {
        id: row.id,
        kind: row.kind,
        movedOn: row.moved_on,
        amountCents: row.amount_cents,
        costCents: row.cost_cents,
        remainingCents: row.kind === "buy" ? row.cost_cents - soldCents : 0,
        accountId: row.account_id,
        accountName: row.account_id ? (names.get(row.account_id) ?? "Removed account") : null,
        buyId: row.buy_id,
        note: row.note,
        locked: Number(row.locked) === 1,
        beforeBooks: Boolean(openingOn && row.moved_on < openingOn),
      };
    });
    return {
      id: fund.id,
      name: fund.name,
      investedCents: entriesOut.reduce((sum, row) => sum + (row.kind === "buy" ? row.remainingCents : 0), 0),
      entries: entriesOut,
    };
  });
  return {
    openingOn,
    investedCents: list.reduce((sum, fund) => sum + fund.investedCents, 0),
    funds: list,
  };
}

async function fundIdFor(db: BookDb, body: Record<string, unknown>): Promise<string> {
  if (typeof body.fundId === "string" && body.fundId.trim()) {
    const row = await db.prepare("SELECT id FROM mutual_funds WHERE id = ?").bind(body.fundId.trim()).first<{ id: string }>();
    if (!row) throw new InputError("That fund is no longer here. Refresh and try again.", 404);
    return row.id;
  }
  const name = personName(body.fundName, "Fund name");
  const existing = await db.prepare("SELECT id FROM mutual_funds WHERE name = ?").bind(name).first<{ id: string }>();
  if (existing) return existing.id;
  const id = crypto.randomUUID();
  await db.prepare("INSERT INTO mutual_funds (id, name, created_at) VALUES (?, ?, ?)").bind(id, name, new Date().toISOString()).run();
  return id;
}

async function entriesOf(db: BookDb, fundId: string): Promise<EntryRow[]> {
  const { results } = await db
    .prepare(
      `SELECT id, fund_id, kind, moved_on, amount_cents, cost_cents, account_id, buy_id, note, COALESCE(locked, 0) AS locked, created_at
       FROM fund_entries WHERE fund_id = ?`,
    )
    .bind(fundId)
    .all<EntryRow>();
  return results;
}

async function readEntry(db: BookDb, body: Record<string, unknown>, existing?: EntryRow) {
  const kind = existing?.kind ?? (body.kind === "sell" ? "sell" : body.kind === "buy" ? "buy" : "");
  if (!kind) throw new InputError("Choose buy or sell.");
  const movedOn = day(body.movedOn, "date");
  const amount = moneyCents(body.amount);
  const note = noteOf(body.note);
  const openingOn = await openingDay(db);
  const beforeBooks = Boolean(openingOn && movedOn < openingOn);
  if (kind === "sell" && beforeBooks) throw new InputError("Record a sale on or after the opening date.");

  const fundId = existing?.fund_id ?? (await fundIdFor(db, body));
  let cost = amount;
  let accountId: string | null = null;
  let buyId: string | null = null;

  if (kind === "sell") {
    buyId = typeof body.buyId === "string" && body.buyId.trim() ? body.buyId.trim() : existing?.buy_id ?? "";
    if (!buyId) throw new InputError("Choose which investment you are selling.");
    const rows = await entriesOf(db, fundId);
    const buy = rows.find((row) => row.id === buyId && row.kind === "buy");
    if (!buy) throw new InputError("That investment is no longer here.");
    cost = body.cost === undefined || body.cost === null || body.cost === "" ? amount : moneyCents(body.cost);
    const left = buy.cost_cents - soldFrom(rows, buy.id, existing?.id);
    if (cost > left) throw new InputError("That is more than the amount still invested in this line.");
    accountId = (await mustAccount(db, body.accountId, "which account received the money")).id;
  } else {
    if (!beforeBooks) accountId = (await mustAccount(db, body.accountId, "which account paid")).id;
    if (existing) {
      const sold = soldFrom(await entriesOf(db, fundId), existing.id);
      if (amount < sold) throw new InputError("This line already has sales. The invested amount cannot be less than what was sold.");
    }
  }

  return { fundId, kind, movedOn, amount, cost, accountId, buyId, note };
}

export function registerFunds(app: Hono<AppEnv>): void {
  app.get("/api/funds", async (c) => c.json(await listFunds(c.get("db"))));

  app.post("/api/funds", async (c) => {
    const db = c.get("db");
    const name = personName((await jsonObject(c.req.raw)).name, "Fund name");
    const existing = await db.prepare("SELECT id, name FROM mutual_funds WHERE name = ?").bind(name).first<{ id: string; name: string }>();
    if (existing) return c.json({ id: existing.id, name: existing.name, created: false });
    const id = crypto.randomUUID();
    try {
      await db.prepare("INSERT INTO mutual_funds (id, name, created_at) VALUES (?, ?, ?)").bind(id, name, new Date().toISOString()).run();
    } catch (error) {
      if (isUnique(error)) throw new InputError("That fund already exists.", 409);
      throw error;
    }
    return c.json({ id, name, created: true });
  });

  app.post("/api/funds/entries", async (c) => {
    const db = c.get("db");
    const input = await readEntry(db, await jsonObject(c.req.raw));
    const id = crypto.randomUUID();
    await db
      .prepare(
        `INSERT INTO fund_entries (id, fund_id, kind, moved_on, amount_cents, cost_cents, account_id, buy_id, note, locked, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)`,
      )
      .bind(id, input.fundId, input.kind, input.movedOn, input.amount, input.cost, input.accountId, input.buyId, input.note, new Date().toISOString())
      .run();
    return c.json(await listFunds(db));
  });

  app.patch("/api/funds/entries/:id", async (c) => {
    const db = c.get("db");
    const id = c.req.param("id");
    const existing = await db
      .prepare(
        `SELECT id, fund_id, kind, moved_on, amount_cents, cost_cents, account_id, buy_id, note, COALESCE(locked, 0) AS locked, created_at
         FROM fund_entries WHERE id = ?`,
      )
      .bind(id)
      .first<EntryRow>();
    if (!existing) throw new InputError("That entry is no longer here.", 404);
    if (Number(existing.locked) === 1) throw new InputError("That investment is locked and cannot be changed.");
    const input = await readEntry(db, await jsonObject(c.req.raw), existing);
    await db
      .prepare(
        `UPDATE fund_entries
         SET moved_on = ?, amount_cents = ?, cost_cents = ?, account_id = ?, note = ?
         WHERE id = ?`,
      )
      .bind(input.movedOn, input.amount, input.cost, input.accountId, input.note, id)
      .run();
    return c.json(await listFunds(db));
  });

  app.post("/api/funds/entries/:id/lock", async (c) => {
    const db = c.get("db");
    const id = c.req.param("id");
    const row = await db.prepare("SELECT id, COALESCE(locked, 0) AS locked FROM fund_entries WHERE id = ?").bind(id).first<{ id: string; locked: number }>();
    if (!row) throw new InputError("That entry is no longer here.", 404);
    if (Number(row.locked) !== 1) await db.prepare("UPDATE fund_entries SET locked = 1 WHERE id = ?").bind(id).run();
    return c.json(await listFunds(db));
  });

  app.delete("/api/funds/entries/:id", async (c) => {
    const db = c.get("db");
    const id = c.req.param("id");
    const row = await db
      .prepare("SELECT id, fund_id, kind, COALESCE(locked, 0) AS locked FROM fund_entries WHERE id = ?")
      .bind(id)
      .first<{ id: string; fund_id: string; kind: "buy" | "sell"; locked: number }>();
    if (!row) throw new InputError("That entry is no longer here.", 404);
    if (Number(row.locked) === 1) throw new InputError("That investment is locked and cannot be deleted.");
    if (row.kind === "buy") {
      const sale = await db.prepare("SELECT id FROM fund_entries WHERE buy_id = ? LIMIT 1").bind(id).first();
      if (sale) throw new InputError("Remove the sales on this line first.");
    }
    await db.prepare("DELETE FROM fund_entries WHERE id = ?").bind(id).run();
    const left = await db.prepare("SELECT COUNT(*) AS n FROM fund_entries WHERE fund_id = ?").bind(row.fund_id).first<{ n: number }>();
    if (Number(left?.n ?? 0) === 0) await db.prepare("DELETE FROM mutual_funds WHERE id = ?").bind(row.fund_id).run();
    return c.json(await listFunds(db));
  });

  app.patch("/api/funds/:id", async (c) => {
    const db = c.get("db");
    const id = c.req.param("id");
    const existing = await db.prepare("SELECT id FROM mutual_funds WHERE id = ?").bind(id).first();
    if (!existing) throw new InputError("That fund is no longer here.", 404);
    const name = personName((await jsonObject(c.req.raw)).name, "Fund name");
    try {
      await db.prepare("UPDATE mutual_funds SET name = ? WHERE id = ?").bind(name, id).run();
    } catch (error) {
      if (isUnique(error)) throw new InputError("That fund already exists.", 409);
      throw error;
    }
    return c.json(await listFunds(db));
  });

  app.delete("/api/funds/:id", async (c) => {
    const db = c.get("db");
    const id = c.req.param("id");
    const used = await db.prepare("SELECT COUNT(*) AS n FROM fund_entries WHERE fund_id = ?").bind(id).first<{ n: number }>();
    if (Number(used?.n ?? 0) > 0) throw new InputError("That fund still has investments.");
    const result = await db.prepare("DELETE FROM mutual_funds WHERE id = ?").bind(id).run();
    if (!result.meta.changes) throw new InputError("That fund is no longer here.", 404);
    return c.json(await listFunds(db));
  });
}

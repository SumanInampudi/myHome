import type { Hono } from "hono";
import { mustAccount, openingDay } from "./accounts";
import { InputError } from "./errors";
import type { AppEnv, BookDb } from "./types";
import { day, jsonObject, moneyCents, noteOf, personName } from "./validate";

type FundRow = { id: string; name: string };
type EntryRow = {
  id: string;
  fund_id: string;
  kind: "buy" | "sell";
  moved_on: string;
  amount_cents: number;
  cost_cents: number;
  account_id: string | null;
  note: string;
  created_at: string;
};

function investedOf(entries: EntryRow[]): number {
  return entries.reduce((sum, row) => sum + (row.kind === "buy" ? row.cost_cents : -row.cost_cents), 0);
}

async function listFunds(db: BookDb) {
  const openingOn = await openingDay(db);
  const [funds, entries, accounts] = await Promise.all([
    db.prepare("SELECT id, name FROM mutual_funds ORDER BY name").all<FundRow>(),
    db.prepare(
      `SELECT id, fund_id, kind, moved_on, amount_cents, cost_cents, account_id, note, created_at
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
    return {
      id: fund.id,
      name: fund.name,
      investedCents: investedOf(rows),
      entries: rows.map((row) => ({
        id: row.id,
        kind: row.kind,
        movedOn: row.moved_on,
        amountCents: row.amount_cents,
        costCents: row.cost_cents,
        accountId: row.account_id,
        accountName: row.account_id ? (names.get(row.account_id) ?? "Removed account") : null,
        note: row.note,
        beforeBooks: Boolean(openingOn && row.moved_on < openingOn),
      })),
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

async function remainingCost(db: BookDb, fundId: string, exceptId?: string): Promise<number> {
  const { results } = await db
    .prepare("SELECT id, kind, cost_cents FROM fund_entries WHERE fund_id = ?")
    .bind(fundId)
    .all<{ id: string; kind: "buy" | "sell"; cost_cents: number }>();
  return results
    .filter((row) => row.id !== exceptId)
    .reduce((sum, row) => sum + (row.kind === "buy" ? row.cost_cents : -row.cost_cents), 0);
}

export function registerFunds(app: Hono<AppEnv>): void {
  app.get("/api/funds", async (c) => c.json(await listFunds(c.get("db"))));

  app.post("/api/funds/entries", async (c) => {
    const db = c.get("db");
    const body = await jsonObject(c.req.raw);
    const kind = body.kind === "sell" ? "sell" : body.kind === "buy" ? "buy" : "";
    if (!kind) throw new InputError("Choose buy or sell.");
    const movedOn = day(body.movedOn, "date");
    const amount = moneyCents(body.amount);
    const note = noteOf(body.note);
    const openingOn = await openingDay(db);
    const beforeBooks = Boolean(openingOn && movedOn < openingOn);
    if (kind === "sell" && beforeBooks) throw new InputError("Record a sale on or after the opening date.");

    const fundId = await fundIdFor(db, body);
    let cost = amount;
    let accountId: string | null = null;
    if (kind === "sell") {
      cost = body.cost === undefined || body.cost === null || body.cost === "" ? amount : moneyCents(body.cost);
      const left = await remainingCost(db, fundId);
      if (cost > left) throw new InputError("That is more than the amount still invested in this fund.");
      accountId = (await mustAccount(db, body.accountId, "which account received the money")).id;
    } else if (!beforeBooks) {
      accountId = (await mustAccount(db, body.accountId, "which account paid")).id;
    }

    const id = crypto.randomUUID();
    await db
      .prepare(
        `INSERT INTO fund_entries (id, fund_id, kind, moved_on, amount_cents, cost_cents, account_id, note, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(id, fundId, kind, movedOn, amount, cost, accountId, note, new Date().toISOString())
      .run();
    return c.json(await listFunds(db));
  });

  app.delete("/api/funds/entries/:id", async (c) => {
    const db = c.get("db");
    const id = c.req.param("id");
    const row = await db.prepare("SELECT id, fund_id, kind FROM fund_entries WHERE id = ?").bind(id).first<{ id: string; fund_id: string; kind: "buy" | "sell" }>();
    if (!row) throw new InputError("That entry is no longer here.", 404);
    if (row.kind === "buy" && (await remainingCost(db, row.fund_id, id)) < 0) {
      throw new InputError("Remove the sales on this fund first.");
    }
    await db.prepare("DELETE FROM fund_entries WHERE id = ?").bind(id).run();
    const left = await db.prepare("SELECT COUNT(*) AS n FROM fund_entries WHERE fund_id = ?").bind(row.fund_id).first<{ n: number }>();
    if (Number(left?.n ?? 0) === 0) await db.prepare("DELETE FROM mutual_funds WHERE id = ?").bind(row.fund_id).run();
    return c.json(await listFunds(db));
  });
}

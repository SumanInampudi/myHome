import type { Hono } from "hono";
import { accountBalances, entriesIn, listAccountRows, openingOf } from "./accounts";
import { rupees } from "./activity";
import { CARD_METHOD } from "./cardCycle";
import { InputError } from "./errors";
import type { AppEnv, BookDb } from "./types";
import { jsonObject, labelName, moneyCents } from "./validate";

function blank(value: unknown): boolean {
  return value === undefined || value === null || String(value).trim() === "";
}

function monthDay(value: unknown, label: string): number | null {
  if (blank(value)) return null;
  const n = Number(value);
  if (!Number.isInteger(n) || n < 1 || n > 31) throw new InputError(`Enter the ${label} as a day from 1 to 31.`);
  return n;
}

async function readCard(db: BookDb, body: Record<string, unknown>, id: string | null) {
  const name = labelName(body.name, "card name");
  const rows = await listAccountRows(db);
  if (rows.some((row) => row.id !== id && row.name.toLowerCase() === name.toLowerCase())) {
    throw new InputError(`There is already an account named ${name}.`);
  }
  const limit = blank(body.limit) || /^0+(\.0+)?$/.test(String(body.limit).trim()) ? null : moneyCents(body.limit);
  const statementDay = monthDay(body.statementDay, "statement day");
  const dueDay = monthDay(body.dueDay, "due day");
  if (statementDay != null && statementDay === dueDay) throw new InputError("Choose different statement and due days.");
  return { name, opening: openingOf(body.opening), limit, statementDay, dueDay, rows };
}

async function mustCard(db: BookDb, id: string) {
  const card = (await listAccountRows(db)).find((row) => row.id === id && row.kind === "card");
  if (!card) throw new InputError("That credit card is no longer here.", 404);
  return card;
}

async function cardMethod(db: BookDb, now: string): Promise<D1PreparedStatement | null> {
  if (await db.prepare("SELECT 1 FROM payment_methods WHERE id = ?").bind(CARD_METHOD).first()) return null;
  const { results } = await db.prepare("SELECT lower(name) AS name FROM payment_methods").all<{ name: string }>();
  const taken = new Set(results.map((row) => row.name));
  const name = ["Credit card", "Credit cards", "My credit cards"].find((option) => !taken.has(option.toLowerCase())) ?? "Credit card account";
  return db.prepare("INSERT INTO payment_methods (id, name, sort_order, created_at) VALUES (?, ?, 40, ?)").bind(CARD_METHOD, name, now);
}

export function registerCards(app: Hono<AppEnv>): void {
  app.post("/api/cards", async (c) => {
    const db = c.get("db");
    const card = await readCard(db, await jsonObject(c.req.raw), null);
    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    const sort = card.rows.reduce((max, row) => Math.max(max, Number(row.sort_order) || 0), 0) + 1;
    const method = await cardMethod(db, now);
    await db.batch([
      // The accounts table only allows cash or bank; the credit_cards row marks this one as a card.
      db.prepare("INSERT INTO accounts (id, name, kind, opening_cents, sort_order, created_at) VALUES (?, ?, 'bank', 0, ?, ?)").bind(id, card.name, sort, now),
      db
        .prepare("INSERT INTO credit_cards (account_id, opening_owed_cents, limit_cents, statement_day, due_day) VALUES (?, ?, ?, ?, ?)")
        .bind(id, card.opening, card.limit, card.statementDay, card.dueDay),
      ...(method ? [method] : []),
    ]);
    return c.json({ id }, 201);
  });

  app.patch("/api/cards/:id", async (c) => {
    const db = c.get("db");
    const id = c.req.param("id");
    await mustCard(db, id);
    const card = await readCard(db, await jsonObject(c.req.raw), id);
    await db.batch([
      db.prepare("UPDATE accounts SET name = ? WHERE id = ?").bind(card.name, id),
      db
        .prepare("UPDATE credit_cards SET opening_owed_cents = ?, limit_cents = ?, statement_day = ?, due_day = ? WHERE account_id = ?")
        .bind(card.opening, card.limit, card.statementDay, card.dueDay, id),
    ]);
    return c.json({ id });
  });

  app.delete("/api/cards/:id", async (c) => {
    const db = c.get("db");
    const id = c.req.param("id");
    const card = await mustCard(db, id);
    const balance = (await accountBalances(db)).accounts.find((account) => account.id === id)?.balanceCents ?? 0;
    if (balance < 0) throw new InputError(`${card.name} still has ${rupees(-balance)} owed. Pay it off first.`);
    if (balance > 0) throw new InputError(`${card.name} still has ${rupees(balance)} credit on it.`);
    if ((await entriesIn(db, id)) > 0) throw new InputError(`${card.name} has past entries, so it stays to keep that history.`);
    await db.batch([db.prepare("DELETE FROM credit_cards WHERE account_id = ?").bind(id), db.prepare("DELETE FROM accounts WHERE id = ?").bind(id)]);
    return c.json({ ok: true });
  });
}

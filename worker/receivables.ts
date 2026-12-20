import type { Hono } from "hono";
import { InputError } from "./errors";
import { istToday } from "./reports";
import type { AppEnv } from "./types";
import { day, jsonObject, moneyCents, noteOf, personName } from "./validate";

type ReceivableRow = {
  id: string;
  person_name: string;
  lent_on: string;
  due_on: string | null;
  amount_cents: number;
  note: string;
  created_at: string;
};

type PaymentRow = {
  id: string;
  receivable_id: string;
  paid_on: string;
  amount_cents: number;
  interest_cents: number;
  note: string;
  created_at: string;
};

function optionalDay(raw: unknown): string | null {
  if (raw === undefined || raw === null) return null;
  const text = String(raw).trim();
  if (!text) return null;
  return day(text, "Due date");
}

function optionalMoneyCents(raw: unknown): number {
  if (raw === undefined || raw === null) return 0;
  const text = String(raw).trim();
  if (!text || text === "0" || text === "0.00") return 0;
  return moneyCents(text);
}

async function ensureInterestComponent(db: D1Database, now: string): Promise<string> {
  const existing = await db
    .prepare("SELECT id FROM revenue_components WHERE name = ? COLLATE NOCASE")
    .bind("Interest")
    .first<{ id: string }>();
  if (existing) return existing.id;
  const id = crypto.randomUUID();
  await db
    .prepare("INSERT INTO revenue_components (id, name, sort_order, created_at) VALUES (?, ?, 90, ?)")
    .bind(id, "Interest", now)
    .run();
  return id;
}

export function registerReceivables(app: Hono<AppEnv>): void {
  app.get("/api/receivables", async (c) => {
    const [rowsResult, paymentsResult] = await Promise.all([
      c.env.DB.prepare(
        `SELECT id, person_name, lent_on, due_on, amount_cents, note, created_at
         FROM receivables
         ORDER BY lent_on DESC, created_at DESC`,
      ).all<ReceivableRow>(),
      c.env.DB.prepare(
        `SELECT id, receivable_id, paid_on, amount_cents, COALESCE(interest_cents, 0) AS interest_cents, note, created_at
         FROM receivable_payments
         ORDER BY paid_on DESC, created_at DESC`,
      ).all<PaymentRow>(),
    ]);

    const byReceivable = new Map<string, PaymentRow[]>();
    for (const payment of paymentsResult.results) {
      const list = byReceivable.get(payment.receivable_id);
      if (list) list.push(payment);
      else byReceivable.set(payment.receivable_id, [payment]);
    }

    let totalLentCents = 0;
    let totalRepaidCents = 0;
    let totalOwedCents = 0;
    let openCount = 0;

    const entries = rowsResult.results.map((row) => {
      const payments = (byReceivable.get(row.id) ?? []).map((payment) => ({
        id: payment.id,
        paidOn: payment.paid_on,
        amountCents: payment.amount_cents,
        interestCents: payment.interest_cents ?? 0,
        note: payment.note,
      }));
      const paidCents = payments.reduce((sum, p) => sum + p.amountCents, 0);
      const remainingCents = Math.max(0, row.amount_cents - paidCents);
      const settled = remainingCents === 0;

      totalLentCents += row.amount_cents;
      totalRepaidCents += paidCents;
      totalOwedCents += remainingCents;
      if (!settled) openCount += 1;

      return {
        id: row.id,
        personName: row.person_name,
        lentOn: row.lent_on,
        dueOn: row.due_on,
        amountCents: row.amount_cents,
        paidCents,
        remainingCents,
        settled,
        note: row.note,
        payments,
      };
    });

    return c.json({
      today: istToday(),
      totalLentCents,
      totalRepaidCents,
      totalOwedCents,
      openCount,
      entries,
    });
  });

  app.post("/api/receivables", async (c) => {
    const body = await jsonObject(c.req.raw);
    const name = personName(body.personName, "Person name");
    const lentOn = day(body.lentOn, "Lent date");
    const dueOn = optionalDay(body.dueOn);
    const amount = moneyCents(body.amount);
    const note = noteOf(body.note);
    const user = c.get("user");
    const id = crypto.randomUUID();
    const now = new Date().toISOString();

    await c.env.DB.prepare(
      `INSERT INTO receivables (id, person_name, lent_on, due_on, amount_cents, note, created_by, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    )
      .bind(id, name, lentOn, dueOn, amount, note, user.id, now)
      .run();

    return c.json({ id }, 201);
  });

  app.patch("/api/receivables/:id", async (c) => {
    const id = c.req.param("id");
    const existing = await c.env.DB.prepare("SELECT id FROM receivables WHERE id = ?").bind(id).first();
    if (!existing) throw new InputError("That entry was not found.", 404);

    const body = await jsonObject(c.req.raw);
    const name = personName(body.personName, "Person name");
    const lentOn = day(body.lentOn, "Lent date");
    const dueOn = optionalDay(body.dueOn);
    const amount = moneyCents(body.amount);
    const note = noteOf(body.note);

    await c.env.DB.prepare(
      `UPDATE receivables
       SET person_name = ?, lent_on = ?, due_on = ?, amount_cents = ?, note = ?
       WHERE id = ?`,
    )
      .bind(name, lentOn, dueOn, amount, note, id)
      .run();

    return c.json({ id });
  });

  app.post("/api/receivables/:id/payments", async (c) => {
    const receivableId = c.req.param("id");
    const existing = await c.env.DB.prepare("SELECT id, person_name, amount_cents FROM receivables WHERE id = ?")
      .bind(receivableId)
      .first<{ id: string; person_name: string; amount_cents: number }>();
    if (!existing) throw new InputError("That entry was not found.", 404);

    const body = await jsonObject(c.req.raw);
    const paidOn = day(body.paidOn, "Repayment date");
    const amount = moneyCents(body.amount);
    const interest = optionalMoneyCents(body.interest);
    const note = noteOf(body.note);
    const user = c.get("user");
    const id = crypto.randomUUID();
    const now = new Date().toISOString();

    await c.env.DB.prepare(
      `INSERT INTO receivable_payments (id, receivable_id, paid_on, amount_cents, interest_cents, note, created_by, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    )
      .bind(id, receivableId, paidOn, amount, interest, note, user.id, now)
      .run();

    if (interest > 0) {
      const componentId = await ensureInterestComponent(c.env.DB, now);
      const revNote = note
        ? `Interest from ${existing.person_name} · ${note}`
        : `Interest from ${existing.person_name}`;
      await c.env.DB.prepare(
        `INSERT INTO revenues (id, component_id, amount_cents, received_on, note, entered_by, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
      )
        .bind(crypto.randomUUID(), componentId, interest, paidOn, revNote.slice(0, 240), user.id, now)
        .run();
    }

    return c.json({ id }, 201);
  });
}

import type { Hono } from "hono";
import { CASH_ACCOUNT, MAIN_BANK, mustAccount } from "./accounts";
import { InputError } from "./errors";
import { istToday } from "./reports";
import type { AppEnv, BookDb } from "./types";
import { day, jsonObject, moneyCents, noteOf, personName } from "./validate";

type ReceivableRow = {
  id: string;
  person_name: string;
  lent_on: string;
  due_on: string | null;
  amount_cents: number;
  interest_rate_monthly: number;
  lent_from: string | null;
  note: string;
  created_at: string;
  locked: number;
};

type PaymentRow = {
  id: string;
  receivable_id: string;
  paid_on: string;
  amount_cents: number;
  interest_cents: number;
  account_id: string;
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

function optionalRate(raw: unknown): number {
  if (raw === undefined || raw === null) return 0;
  const text = String(raw).trim();
  if (!text) return 0;
  const value = Number(text);
  if (!Number.isFinite(value) || value < 0 || value > 50) {
    throw new InputError("Interest rate must be between 0 and 50 ₹ per ₹100/month.");
  }
  return Math.round(value * 100) / 100;
}

async function ensureInterestComponent(db: BookDb, now: string): Promise<string> {
  const name = "Interest on owed amount";
  const existing = await db
    .prepare("SELECT id FROM revenue_components WHERE name = ? COLLATE NOCASE")
    .bind(name)
    .first<{ id: string }>();
  if (existing) return existing.id;
  const id = crypto.randomUUID();
  await db
    .prepare("INSERT INTO revenue_components (id, name, sort_order, created_at) VALUES (?, ?, 90, ?)")
    .bind(id, name, now)
    .run();
  return id;
}

/** Loans recorded before accounts existed have no lent_from, so they stay out of account balances. */
async function lentFromOf(db: BookDb, raw: unknown): Promise<string | null> {
  if (raw === undefined || raw === null || raw === "") return null;
  return (await mustAccount(db, raw, "where the money was lent from")).id;
}

export function registerReceivables(app: Hono<AppEnv>): void {
  app.get("/api/receivables", async (c) => {
    const [rowsResult, paymentsResult] = await Promise.all([
      c.get("db").prepare(
        `SELECT id, person_name, lent_on, due_on, amount_cents,
                COALESCE(interest_rate_monthly, 0) AS interest_rate_monthly,
                lent_from, note, created_at, COALESCE(locked, 0) AS locked
         FROM receivables
         ORDER BY lent_on DESC, created_at DESC`,
      ).all<ReceivableRow>(),
      c.get("db").prepare(
        `SELECT id, receivable_id, paid_on, amount_cents, COALESCE(interest_cents, 0) AS interest_cents,
                COALESCE(account_id, '${MAIN_BANK}') AS account_id, note, created_at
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
        accountId: payment.account_id,
        note: payment.note,
      }));
      const paidCents = payments.reduce((sum, p) => sum + p.amountCents, 0);
      const interestPaidCents = payments.reduce((sum, p) => sum + p.interestCents, 0);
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
        interestRateMonthly: Number(row.interest_rate_monthly) || 0,
        lentFrom: row.lent_from,
        paidCents,
        interestPaidCents,
        remainingCents,
        settled,
        locked: Number(row.locked) === 1,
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
    const rate = optionalRate(body.interestRateMonthly);
    const note = noteOf(body.note);
    const lentFrom = await lentFromOf(c.get("db"), body.lentFrom);
    const user = c.get("user");
    const id = crypto.randomUUID();
    const now = new Date().toISOString();

    await c.get("db").prepare(
      `INSERT INTO receivables (id, person_name, lent_on, due_on, amount_cents, interest_rate_monthly, lent_from, note, created_by, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
      .bind(id, name, lentOn, dueOn, amount, rate, lentFrom, note, user.id, now)
      .run();

    return c.json({ id }, 201);
  });

  app.patch("/api/receivables/:id", async (c) => {
    const id = c.req.param("id");
    const existing = await c.get("db").prepare("SELECT id, COALESCE(locked, 0) AS locked FROM receivables WHERE id = ?")
      .bind(id)
      .first<{ id: string; locked: number }>();
    if (!existing) throw new InputError("That entry was not found.", 404);
    if (Number(existing.locked) === 1) throw new InputError("That entry is locked and cannot be changed.");

    const body = await jsonObject(c.req.raw);
    const name = personName(body.personName, "Person name");
    const lentOn = day(body.lentOn, "Lent date");
    const dueOn = optionalDay(body.dueOn);
    const amount = moneyCents(body.amount);
    const rate = optionalRate(body.interestRateMonthly);
    const note = noteOf(body.note);
    const lentFrom = await lentFromOf(c.get("db"), body.lentFrom);

    await c.get("db").prepare(
      `UPDATE receivables
       SET person_name = ?, lent_on = ?, due_on = ?, amount_cents = ?, interest_rate_monthly = ?, lent_from = ?, note = ?
       WHERE id = ?`,
    )
      .bind(name, lentOn, dueOn, amount, rate, lentFrom, note, id)
      .run();

    return c.json({ id });
  });

  app.post("/api/receivables/:id/lock", async (c) => {
    const id = c.req.param("id");
    const res = await c.get("db").prepare("UPDATE receivables SET locked = 1 WHERE id = ?").bind(id).run();
    if (!res.meta.changes) throw new InputError("That entry was not found.", 404);
    return c.json({ id, locked: true });
  });

  app.post("/api/receivables/:id/payments", async (c) => {
    const receivableId = c.req.param("id");
    const existing = await c.get("db").prepare("SELECT id, person_name, amount_cents FROM receivables WHERE id = ?")
      .bind(receivableId)
      .first<{ id: string; person_name: string; amount_cents: number }>();
    if (!existing) throw new InputError("That entry was not found.", 404);

    const body = await jsonObject(c.req.raw);
    const paidOn = day(body.paidOn, "Repayment date");
    const amount = optionalMoneyCents(body.amount);
    const interest = optionalMoneyCents(body.interest);
    if (amount <= 0 && interest <= 0) {
      throw new InputError("Enter a principal or interest amount.");
    }
    const note = noteOf(body.note);
    const account = (await mustAccount(c.get("db"), body.accountId, "where the money arrived")).id;
    const user = c.get("user");
    const id = crypto.randomUUID();
    const now = new Date().toISOString();

    await c.get("db").prepare(
      `INSERT INTO receivable_payments (id, receivable_id, paid_on, amount_cents, interest_cents, account_id, note, created_by, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
      .bind(id, receivableId, paidOn, amount, interest, account, note, user.id, now)
      .run();

    if (interest > 0) {
      const componentId = await ensureInterestComponent(c.get("db"), now);
      const revNote = note
        ? `Interest from ${existing.person_name} · ${note}`
        : `Interest from ${existing.person_name}`;
      await c.get("db").prepare(
        `INSERT INTO revenues (id, component_id, amount_cents, received_on, note, entered_by, created_at, payment_method_id, account_id)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
        .bind(crypto.randomUUID(), componentId, interest, paidOn, revNote.slice(0, 240), user.id, now, account === CASH_ACCOUNT ? "pm-cash" : "pm-bank", account)
        .run();
    }

    return c.json({ id }, 201);
  });
}

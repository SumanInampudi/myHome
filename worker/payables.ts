import type { Hono } from "hono";
import { InputError } from "./errors";
import { istToday } from "./reports";
import type { AppEnv, BookDb } from "./types";
import { day, jsonObject, moneyCents, noteOf, personName } from "./validate";

type PayableRow = {
  id: string;
  person_name: string;
  borrowed_on: string;
  due_on: string | null;
  amount_cents: number;
  interest_rate_monthly: number;
  received_as: string;
  note: string;
  locked: number;
};

type PaymentRow = {
  id: string;
  payable_id: string;
  paid_on: string;
  amount_cents: number;
  interest_cents: number;
  paid_from: string;
  note: string;
};

function optionalDay(raw: unknown): string | null {
  if (raw === undefined || raw === null) return null;
  const text = String(raw).trim();
  if (!text) return null;
  return day(text, "Due date");
}

function optionalMoney(raw: unknown): number {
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

function pocketOf(raw: unknown, label: string): "bank" | "cash" {
  if (raw === "cash" || raw === "bank") return raw;
  if (raw === undefined || raw === null || raw === "") return "bank";
  throw new InputError(`Choose Cash or Bank for ${label}.`);
}

function daysBetween(fromIso: string, toIso: string): number {
  const from = Date.parse(`${fromIso}T00:00:00Z`);
  const to = Date.parse(`${toIso}T00:00:00Z`);
  if (!Number.isFinite(from) || !Number.isFinite(to)) return 0;
  return Math.max(0, Math.round((to - from) / 86_400_000));
}

async function ensureInterestCategory(db: BookDb, now: string): Promise<string> {
  const existing = await db
    .prepare("SELECT id FROM expense_categories WHERE name = ? COLLATE NOCASE")
    .bind("Interest paid")
    .first<{ id: string }>();
  if (existing) return existing.id;
  const id = crypto.randomUUID();
  await db
    .prepare("INSERT INTO expense_categories (id, name, sort_order, created_at) VALUES (?, ?, 90, ?)")
    .bind(id, "Interest paid", now)
    .run();
  return id;
}

export function registerPayables(app: Hono<AppEnv>): void {
  app.get("/api/payables", async (c) => {
    const today = istToday();
    const [rows, payments] = await Promise.all([
      c.get("db").prepare(
        `SELECT id, person_name, borrowed_on, due_on, amount_cents,
                COALESCE(interest_rate_monthly, 0) AS interest_rate_monthly,
                COALESCE(received_as, 'bank') AS received_as,
                note, COALESCE(locked, 0) AS locked
         FROM payables ORDER BY borrowed_on DESC, created_at DESC`,
      ).all<PayableRow>(),
      c.get("db").prepare(
        `SELECT id, payable_id, paid_on, amount_cents, COALESCE(interest_cents, 0) AS interest_cents,
                COALESCE(paid_from, 'bank') AS paid_from, note
         FROM payable_payments ORDER BY paid_on DESC, created_at DESC`,
      ).all<PaymentRow>(),
    ]);

    const byPayable = new Map<string, PaymentRow[]>();
    for (const payment of payments.results) {
      const list = byPayable.get(payment.payable_id);
      if (list) list.push(payment);
      else byPayable.set(payment.payable_id, [payment]);
    }

    let totalOweCents = 0;
    let totalDueCents = 0;
    let totalBorrowedCents = 0;
    let totalRepaidCents = 0;
    let openCount = 0;

    const entries = rows.results.map((row) => {
      const history = (byPayable.get(row.id) ?? []).map((payment) => ({
        id: payment.id,
        paidOn: payment.paid_on,
        amountCents: payment.amount_cents,
        interestCents: payment.interest_cents,
        paidFrom: payment.paid_from === "cash" ? "cash" : "bank",
        note: payment.note,
      }));
      const paidCents = history.reduce((sum, payment) => sum + payment.amountCents, 0);
      const remainingCents = Math.max(0, row.amount_cents - paidCents);
      const settled = remainingCents === 0;
      const rate = Number(row.interest_rate_monthly) || 0;
      const lastInterest = history.find((payment) => payment.interestCents > 0);
      const since = lastInterest ? lastInterest.paidOn : row.borrowed_on;
      const days = settled || rate <= 0 ? 0 : daysBetween(since, today);
      const accruedCents = settled || rate <= 0 ? 0 : Math.round((remainingCents * rate * days) / (100 * 30));

      totalBorrowedCents += row.amount_cents;
      totalRepaidCents += paidCents;
      totalOweCents += remainingCents;
      totalDueCents += remainingCents + accruedCents;
      if (!settled) openCount += 1;

      return {
        id: row.id,
        personName: row.person_name,
        borrowedOn: row.borrowed_on,
        dueOn: row.due_on,
        amountCents: row.amount_cents,
        interestRateMonthly: rate,
        receivedAs: row.received_as === "cash" ? "cash" : "bank",
        paidCents,
        remainingCents,
        accruedCents,
        dueCents: remainingCents + accruedCents,
        settled,
        locked: Number(row.locked) === 1,
        note: row.note,
        payments: history,
      };
    });

    return c.json({
      today,
      totalBorrowedCents,
      totalRepaidCents,
      totalOweCents,
      totalDueCents,
      openCount,
      entries,
    });
  });

  app.post("/api/payables", async (c) => {
    const body = await jsonObject(c.req.raw);
    const user = c.get("user");
    const id = crypto.randomUUID();
    await c.get("db").prepare(
      `INSERT INTO payables
        (id, person_name, borrowed_on, due_on, amount_cents, interest_rate_monthly, received_as, note, locked, created_by, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`,
    )
      .bind(
        id,
        personName(body.personName, "Person name"),
        day(body.borrowedOn, "Borrowed date"),
        optionalDay(body.dueOn),
        moneyCents(body.amount),
        optionalRate(body.interestRateMonthly),
        pocketOf(body.receivedAs, "where the money arrived"),
        noteOf(body.note),
        user.id,
        new Date().toISOString(),
      )
      .run();
    return c.json({ id }, 201);
  });

  app.patch("/api/payables/:id", async (c) => {
    const id = c.req.param("id");
    const existing = await c.get("db").prepare("SELECT id, COALESCE(locked, 0) AS locked FROM payables WHERE id = ?")
      .bind(id)
      .first<{ id: string; locked: number }>();
    if (!existing) throw new InputError("That entry was not found.", 404);
    if (Number(existing.locked) === 1) throw new InputError("That entry is locked and cannot be changed.");
    const body = await jsonObject(c.req.raw);
    await c.get("db").prepare(
      `UPDATE payables
       SET person_name = ?, borrowed_on = ?, due_on = ?, amount_cents = ?, interest_rate_monthly = ?, received_as = ?, note = ?
       WHERE id = ?`,
    )
      .bind(
        personName(body.personName, "Person name"),
        day(body.borrowedOn, "Borrowed date"),
        optionalDay(body.dueOn),
        moneyCents(body.amount),
        optionalRate(body.interestRateMonthly),
        pocketOf(body.receivedAs, "where the money arrived"),
        noteOf(body.note),
        id,
      )
      .run();
    return c.json({ id });
  });

  app.post("/api/payables/:id/lock", async (c) => {
    const id = c.req.param("id");
    const res = await c.get("db").prepare("UPDATE payables SET locked = 1 WHERE id = ?").bind(id).run();
    if (!res.meta.changes) throw new InputError("That entry was not found.", 404);
    return c.json({ id, locked: true });
  });

  app.post("/api/payables/:id/payments", async (c) => {
    const payableId = c.req.param("id");
    const existing = await c.get("db").prepare("SELECT id, person_name FROM payables WHERE id = ?")
      .bind(payableId)
      .first<{ id: string; person_name: string }>();
    if (!existing) throw new InputError("That entry was not found.", 404);

    const body = await jsonObject(c.req.raw);
    const paidOn = day(body.paidOn, "Payment date");
    const amount = optionalMoney(body.amount);
    const interest = optionalMoney(body.interest);
    if (amount <= 0 && interest <= 0) throw new InputError("Enter a principal or interest amount.");
    const paidFrom = pocketOf(body.paidFrom, "where the payment came from");
    const note = noteOf(body.note);
    const user = c.get("user");
    const now = new Date().toISOString();

    await c.get("db").prepare(
      `INSERT INTO payable_payments
        (id, payable_id, paid_on, amount_cents, interest_cents, paid_from, note, created_by, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
      .bind(crypto.randomUUID(), payableId, paidOn, amount, interest, paidFrom, note, user.id, now)
      .run();

    if (interest > 0) {
      const categoryId = await ensureInterestCategory(c.get("db"), now);
      const expenseNote = note
        ? `Interest to ${existing.person_name} · ${note}`
        : `Interest to ${existing.person_name}`;
      await c.get("db").prepare(
        `INSERT INTO expenses (id, category_id, amount_cents, spent_on, note, entered_by, created_at, payment_method_id)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      )
        .bind(
          crypto.randomUUID(),
          categoryId,
          interest,
          paidOn,
          expenseNote.slice(0, 240),
          user.id,
          now,
          paidFrom === "cash" ? "pm-cash" : "pm-bank",
        )
        .run();
    }

    return c.json({ ok: true }, 201);
  });
}

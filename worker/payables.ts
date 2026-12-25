import type { Hono } from "hono";
import { InputError } from "./errors";
import { istToday } from "./reports";
import type { AppEnv } from "./types";
import { day, jsonObject, moneyCents, noteOf, personName } from "./validate";

type PayableRow = {
  id: string;
  person_name: string;
  borrowed_on: string;
  due_on: string | null;
  amount_cents: number;
  note: string;
  locked: number;
};

type PaymentRow = {
  id: string;
  payable_id: string;
  paid_on: string;
  amount_cents: number;
  note: string;
};

function optionalDay(raw: unknown): string | null {
  if (raw === undefined || raw === null) return null;
  const text = String(raw).trim();
  if (!text) return null;
  return day(text, "Due date");
}

export function registerPayables(app: Hono<AppEnv>): void {
  app.get("/api/payables", async (c) => {
    const [rows, payments] = await Promise.all([
      c.env.DB.prepare(
        `SELECT id, person_name, borrowed_on, due_on, amount_cents, note, COALESCE(locked, 0) AS locked
         FROM payables ORDER BY borrowed_on DESC, created_at DESC`,
      ).all<PayableRow>(),
      c.env.DB.prepare(
        `SELECT id, payable_id, paid_on, amount_cents, note
         FROM payable_payments ORDER BY paid_on DESC, created_at DESC`,
      ).all<PaymentRow>(),
    ]);

    const byPayable = new Map<string, PaymentRow[]>();
    for (const payment of payments.results) {
      const list = byPayable.get(payment.payable_id);
      if (list) list.push(payment);
      else byPayable.set(payment.payable_id, [payment]);
    }

    let totalBorrowedCents = 0;
    let totalRepaidCents = 0;
    let totalOweCents = 0;
    let openCount = 0;

    const entries = rows.results.map((row) => {
      const history = (byPayable.get(row.id) ?? []).map((payment) => ({
        id: payment.id,
        paidOn: payment.paid_on,
        amountCents: payment.amount_cents,
        note: payment.note,
      }));
      const paidCents = history.reduce((sum, payment) => sum + payment.amountCents, 0);
      const remainingCents = Math.max(0, row.amount_cents - paidCents);
      const settled = remainingCents === 0;
      totalBorrowedCents += row.amount_cents;
      totalRepaidCents += paidCents;
      totalOweCents += remainingCents;
      if (!settled) openCount += 1;
      return {
        id: row.id,
        personName: row.person_name,
        borrowedOn: row.borrowed_on,
        dueOn: row.due_on,
        amountCents: row.amount_cents,
        paidCents,
        remainingCents,
        settled,
        locked: Number(row.locked) === 1,
        note: row.note,
        payments: history,
      };
    });

    return c.json({
      today: istToday(),
      totalBorrowedCents,
      totalRepaidCents,
      totalOweCents,
      openCount,
      entries,
    });
  });

  app.post("/api/payables", async (c) => {
    const body = await jsonObject(c.req.raw);
    const name = personName(body.personName, "Person name");
    const borrowedOn = day(body.borrowedOn, "Borrowed date");
    const dueOn = optionalDay(body.dueOn);
    const amount = moneyCents(body.amount);
    const note = noteOf(body.note);
    const user = c.get("user");
    const id = crypto.randomUUID();
    await c.env.DB.prepare(
      `INSERT INTO payables (id, person_name, borrowed_on, due_on, amount_cents, note, locked, created_by, created_at)
       VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?)`,
    )
      .bind(id, name, borrowedOn, dueOn, amount, note, user.id, new Date().toISOString())
      .run();
    return c.json({ id }, 201);
  });

  app.patch("/api/payables/:id", async (c) => {
    const id = c.req.param("id");
    const existing = await c.env.DB.prepare("SELECT id, COALESCE(locked, 0) AS locked FROM payables WHERE id = ?")
      .bind(id)
      .first<{ id: string; locked: number }>();
    if (!existing) throw new InputError("That entry was not found.", 404);
    if (Number(existing.locked) === 1) throw new InputError("That entry is locked and cannot be changed.");
    const body = await jsonObject(c.req.raw);
    await c.env.DB.prepare(
      `UPDATE payables SET person_name = ?, borrowed_on = ?, due_on = ?, amount_cents = ?, note = ? WHERE id = ?`,
    )
      .bind(
        personName(body.personName, "Person name"),
        day(body.borrowedOn, "Borrowed date"),
        optionalDay(body.dueOn),
        moneyCents(body.amount),
        noteOf(body.note),
        id,
      )
      .run();
    return c.json({ id });
  });

  app.post("/api/payables/:id/lock", async (c) => {
    const id = c.req.param("id");
    const res = await c.env.DB.prepare("UPDATE payables SET locked = 1 WHERE id = ?").bind(id).run();
    if (!res.meta.changes) throw new InputError("That entry was not found.", 404);
    return c.json({ id, locked: true });
  });

  app.post("/api/payables/:id/payments", async (c) => {
    const payableId = c.req.param("id");
    const existing = await c.env.DB.prepare("SELECT id FROM payables WHERE id = ?").bind(payableId).first();
    if (!existing) throw new InputError("That entry was not found.", 404);
    const body = await jsonObject(c.req.raw);
    const user = c.get("user");
    const id = crypto.randomUUID();
    await c.env.DB.prepare(
      `INSERT INTO payable_payments (id, payable_id, paid_on, amount_cents, note, created_by, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    )
      .bind(id, payableId, day(body.paidOn, "Payment date"), moneyCents(body.amount), noteOf(body.note), user.id, new Date().toISOString())
      .run();
    return c.json({ id }, 201);
  });
}

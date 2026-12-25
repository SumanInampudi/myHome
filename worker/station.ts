import type { Hono } from "hono";
import { calendarDay, clip, createdDetail, rupees } from "./activity";
import { numberOf, optionalDay, optionalText, shortText, wholeNumber } from "./db";
import { InputError } from "./errors";
import { closedMonthList, istMonth, parseMonth, shiftMonth } from "./months";
import { addDays, billStatus, cleanVendor, dueDate, kwhToWh, mondayOf, weekdayIndex } from "./pure";
import { istToday } from "./reports";
import type { AppEnv, BookDb } from "./types";
import { day, jsonObject, moneyCents, noteOf, requiredId } from "./validate";

type BillRow = {
  id: string;
  name: string;
  category_id: string;
  category_name: string;
  amount_cents: number;
  due_day: number;
  vendor: string | null;
  active: number;
  created_at: string;
  expense_id: string | null;
  paid_on: string | null;
  paid_by_name: string | null;
  paid_cents: number | null;
};

function monthLabel(month: string): string {
  return `${month.slice(5, 7)}/${month.slice(0, 4)}`;
}

async function billRows(db: BookDb, month: string, today: string) {
  const { results } = await db
    .prepare(
      `SELECT b.id, b.name, b.category_id, c.name AS category_name, b.amount_cents, b.due_day, b.vendor, b.active, b.created_at,
         p.expense_id, p.paid_on, p.paid_by_name, e.amount_cents AS paid_cents
       FROM bills b
       JOIN expense_categories c ON c.id = b.category_id
       LEFT JOIN bill_payments p ON p.bill_id = b.id AND p.month = ?
       LEFT JOIN expenses e ON e.id = p.expense_id
       ORDER BY b.active DESC, b.due_day, b.name COLLATE NOCASE`,
    )
    .bind(month)
    .all<BillRow>();
  return results.map((row) => {
    const dueOn = dueDate(month, numberOf(row.due_day));
    const paid = Boolean(row.expense_id);
    const active = Number(row.active) === 1;
    return {
      id: row.id,
      name: row.name,
      categoryId: row.category_id,
      categoryName: row.category_name,
      amountCents: numberOf(row.amount_cents),
      dueDay: numberOf(row.due_day),
      vendor: row.vendor,
      active,
      createdOn: row.created_at.slice(0, 10),
      month,
      dueOn,
      status: !active && !paid ? ("paused" as const) : billStatus(dueOn, paid, today),
      payment: paid
        ? { expenseId: row.expense_id as string, paidOn: row.paid_on ?? "", paidByName: row.paid_by_name ?? "", amountCents: numberOf(row.paid_cents) }
        : null,
    };
  });
}

export async function billsNeedingAction(db: BookDb) {
  const today = istToday();
  const current = today.slice(0, 7);
  const weekEnd = addDays(mondayOf(today), 6);
  const months = [...new Set([shiftMonth(current, -1), current, weekEnd.slice(0, 7)])];
  const lists = await Promise.all(months.map((month) => billRows(db, month, today)));
  return lists
    .flat()
    .filter((bill) => bill.active && (bill.status === "overdue" || bill.status === "due-week") && bill.createdOn <= bill.dueOn)
    .sort((a, b) => a.dueOn.localeCompare(b.dueOn));
}

async function readBill(db: BookDb, input: Record<string, unknown>) {
  const categoryId = requiredId(input.categoryId, "Choose a type of expense.");
  const category = await db.prepare("SELECT id FROM expense_categories WHERE id = ?").bind(categoryId).first();
  if (!category) throw new InputError("Choose a type of expense.");
  return {
    name: shortText(input.name, "bill name", 60),
    categoryId,
    amountCents: moneyCents(input.amount),
    dueDay: wholeNumber(input.dueDay, "due day", 1, 31),
    vendor: cleanVendor(input.vendor),
    active: input.active === false ? 0 : 1,
  };
}

function sessionAmount(value: unknown): number {
  const text = typeof value === "number" ? String(value) : typeof value === "string" ? value.trim() : "";
  if (/^0+(\.0{1,2})?$/.test(text)) return 0;
  return moneyCents(text);
}

export async function chargingStats(db: BookDb, from: string | null, to: string | null) {
  const clauses: string[] = [];
  const binds: string[] = [];
  if (from) {
    clauses.push("session_on >= ?");
    binds.push(from);
  }
  if (to) {
    clauses.push("session_on <= ?");
    binds.push(to);
  }
  const where = clauses.length ? `WHERE ${clauses.join(" AND ")}` : "";
  const [totals, days, chargers] = await Promise.all([
    db
      .prepare(`SELECT COUNT(*) AS n, COALESCE(SUM(energy_wh), 0) AS wh, COALESCE(SUM(minutes), 0) AS minutes, COALESCE(SUM(amount_cents), 0) AS total FROM charge_sessions ${where}`)
      .bind(...binds)
      .first<{ n: number; wh: number; minutes: number; total: number }>(),
    db
      .prepare(`SELECT session_on, COUNT(*) AS n, SUM(energy_wh) AS wh, SUM(amount_cents) AS total FROM charge_sessions ${where} GROUP BY session_on`)
      .bind(...binds)
      .all<{ session_on: string; n: number; wh: number; total: number }>(),
    db
      .prepare(
        `SELECT COALESCE(charger, '') AS charger, COUNT(*) AS n, SUM(energy_wh) AS wh, SUM(amount_cents) AS total
         FROM charge_sessions ${where} GROUP BY COALESCE(charger, '') ORDER BY total DESC`,
      )
      .bind(...binds)
      .all<{ charger: string; n: number; wh: number; total: number }>(),
  ]);
  const weekdays = Array.from({ length: 7 }, (_, index) => ({ weekday: index, sessions: 0, energyWh: 0, amountCents: 0, days: 0 }));
  for (const row of days.results) {
    const slot = weekdays[weekdayIndex(row.session_on)];
    slot.sessions += numberOf(row.n);
    slot.energyWh += numberOf(row.wh);
    slot.amountCents += numberOf(row.total);
    slot.days += 1;
  }
  const energyWh = numberOf(totals?.wh);
  const amountCents = numberOf(totals?.total);
  return {
    sessions: numberOf(totals?.n),
    energyWh,
    minutes: numberOf(totals?.minutes),
    amountCents,
    perKwhCents: energyWh > 0 ? Math.round((amountCents * 1000) / energyWh) : null,
    weekdays,
    chargers: chargers.results.map((row) => ({ charger: row.charger, sessions: numberOf(row.n), energyWh: numberOf(row.wh), amountCents: numberOf(row.total) })),
  };
}

export function registerStation(app: Hono<AppEnv>) {
  app.put("/api/expense-categories/:id/budget", async (c) => {
    const id = c.req.param("id");
    const existing = await c.get("db").prepare("SELECT id FROM expense_categories WHERE id = ?").bind(id).first();
    if (!existing) throw new InputError("That expense type is no longer here.", 404);
    const input = await jsonObject(c.req.raw);
    if (input.amount == null || input.amount === "") {
      await c.get("db").prepare("DELETE FROM category_budgets WHERE category_id = ?").bind(id).run();
      return c.json({ id, budgetCents: null });
    }
    const cents = moneyCents(input.amount);
    await c.get("db").prepare(
      `INSERT INTO category_budgets (category_id, monthly_cents, updated_by_name, updated_at) VALUES (?, ?, ?, ?)
       ON CONFLICT (category_id) DO UPDATE SET monthly_cents = excluded.monthly_cents, updated_by_name = excluded.updated_by_name, updated_at = excluded.updated_at`,
    )
      .bind(id, cents, c.get("user").name, new Date().toISOString())
      .run();
    return c.json({ id, budgetCents: cents });
  });

  app.get("/api/bills", async (c) => {
    const requested = c.req.query("month");
    const month = requested ? parseMonth(requested) : istMonth();
    const today = istToday();
    const [bills, categories, closedMonths] = await Promise.all([
      billRows(c.get("db"), month, today),
      c.get("db").prepare("SELECT id, name FROM expense_categories ORDER BY sort_order, name").all<{ id: string; name: string }>(),
      closedMonthList(c.get("db")),
    ]);
    return c.json({ month, today, bills, categories: categories.results, closedMonths });
  });

  app.post("/api/bills", async (c) => {
    const input = await readBill(c.get("db"), await jsonObject(c.req.raw));
    const id = crypto.randomUUID();
    await c.get("db").prepare(
      "INSERT INTO bills (id, name, category_id, amount_cents, due_day, vendor, active, created_by_name, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
    )
      .bind(id, input.name, input.categoryId, input.amountCents, input.dueDay, input.vendor, input.active, c.get("user").name, new Date().toISOString())
      .run();
    return c.json({ id });
  });

  app.patch("/api/bills/:id", async (c) => {
    const id = c.req.param("id");
    const input = await readBill(c.get("db"), await jsonObject(c.req.raw));
    const result = await c.get("db").prepare("UPDATE bills SET name = ?, category_id = ?, amount_cents = ?, due_day = ?, vendor = ?, active = ? WHERE id = ?")
      .bind(input.name, input.categoryId, input.amountCents, input.dueDay, input.vendor, input.active, id)
      .run();
    if (!result.meta.changes) throw new InputError("That bill is no longer here.", 404);
    return c.json({ id });
  });

  app.delete("/api/bills/:id", async (c) => {
    const id = c.req.param("id");
    const used = await c.get("db").prepare("SELECT COUNT(*) AS n FROM bill_payments WHERE bill_id = ?").bind(id).first<{ n: number }>();
    if (numberOf(used?.n) > 0) throw new InputError("That bill has payments. Pause it instead.");
    const result = await c.get("db").prepare("DELETE FROM bills WHERE id = ?").bind(id).run();
    if (!result.meta.changes) throw new InputError("That bill is no longer here.", 404);
    return c.json({ ok: true });
  });

  app.post("/api/bills/:id/pay", async (c) => {
    const id = c.req.param("id");
    const db = c.get("db");
    const bill = await db
      .prepare("SELECT b.id, b.name, b.category_id, c.name AS category_name, b.amount_cents, b.vendor FROM bills b JOIN expense_categories c ON c.id = b.category_id WHERE b.id = ?")
      .bind(id)
      .first<{ id: string; name: string; category_id: string; category_name: string; amount_cents: number; vendor: string | null }>();
    if (!bill) throw new InputError("That bill is no longer here.", 404);
    const input = await jsonObject(c.req.raw);
    const month = parseMonth(input.month);
    const paidOn = day(input.paidOn, "date");
    const amountCents = input.amount == null || input.amount === "" ? numberOf(bill.amount_cents) : moneyCents(input.amount);
    const note = noteOf(input.note) || `${bill.name} · ${monthLabel(month)}`;
    const existing = await db.prepare("SELECT expense_id FROM bill_payments WHERE bill_id = ? AND month = ?").bind(id, month).first();
    if (existing) throw new InputError(`${bill.name} is already paid for ${monthLabel(month)}.`, 409);
    const user = c.get("user");
    const expenseId = crypto.randomUUID();
    const now = new Date().toISOString();
    const detail = createdDetail([
      { label: "Amount", value: rupees(amountCents) },
      { label: "Date", value: calendarDay(paidOn) },
      { label: "Type", value: bill.category_name },
      { label: "Vendor", value: clip(bill.vendor ?? "") },
      { label: "Note", value: clip(note) },
      { label: "Bill", value: `${bill.name} for ${monthLabel(month)}` },
    ]);
    await db.batch([
      db
        .prepare(
          `INSERT INTO expenses (id, category_id, amount_cents, spent_on, note, entered_by, created_at, needs_review)
           VALUES (?, ?, ?, ?, ?, ?, ?, 0)`,
        )
        .bind(expenseId, bill.category_id, amountCents, paidOn, note, user.id, now),
      db
        .prepare("INSERT INTO bill_payments (bill_id, month, expense_id, paid_on, paid_by_name, created_at) VALUES (?, ?, ?, ?, ?, ?)")
        .bind(id, month, expenseId, paidOn, user.name, now),
      db
        .prepare("INSERT INTO activity (id, entity_kind, entity_id, actor_name, action, detail, created_at) VALUES (?, 'expense', ?, ?, 'created', ?, ?)")
        .bind(crypto.randomUUID(), expenseId, user.name, detail, now),
    ]);
    return c.json({ ok: true, expenseId });
  });

  app.get("/api/charging", async (c) => {
    const from = optionalDay(c.req.query("from"));
    const to = optionalDay(c.req.query("to"));
    if (from && to && from > to) throw new InputError("The start date is after the end date.");
    const statsOnly = c.req.query("stats") === "1";
    const db = c.get("db");
    const clauses: string[] = [];
    const binds: string[] = [];
    if (from) {
      clauses.push("s.session_on >= ?");
      binds.push(from);
    }
    if (to) {
      clauses.push("s.session_on <= ?");
      binds.push(to);
    }
    const where = clauses.length ? `WHERE ${clauses.join(" AND ")}` : "";
    const [stats, sessions, components, closedMonths] = await Promise.all([
      chargingStats(db, from, to),
      statsOnly
        ? Promise.resolve({ results: [] as SessionRow[] })
        : db
            .prepare(
              `SELECT s.id, s.session_on, s.energy_wh, s.minutes, s.amount_cents, s.charger, s.note, s.revenue_id, s.entered_by_name, s.created_at
               FROM charge_sessions s ${where}
               ORDER BY s.session_on DESC, s.created_at DESC
               LIMIT 500`,
            )
            .bind(...binds)
            .all<SessionRow>(),
      statsOnly ? Promise.resolve({ results: [] as { id: string; name: string }[] }) : db.prepare("SELECT id, name FROM revenue_components ORDER BY sort_order, name").all<{ id: string; name: string }>(),
      statsOnly ? Promise.resolve([] as string[]) : closedMonthList(db),
    ]);
    return c.json({
      stats,
      components: components.results,
      closedMonths,
      sessions: sessions.results.map((row) => ({
        id: row.id,
        sessionOn: row.session_on,
        energyWh: numberOf(row.energy_wh),
        minutes: numberOf(row.minutes),
        amountCents: numberOf(row.amount_cents),
        charger: row.charger,
        note: row.note ?? "",
        revenueId: row.revenue_id,
        enteredByName: row.entered_by_name,
      })),
    });
  });

  app.post("/api/charging", async (c) => {
    const input = await jsonObject(c.req.raw);
    if (!Array.isArray(input.rows) || input.rows.length === 0) throw new InputError("Add at least one session.");
    if (input.rows.length > 500) throw new InputError("Import up to 500 sessions at a time.");
    const raw = input.rows as unknown[];
    const rows = raw.map((item, index) => {
      const label = raw.length > 1 ? `Row ${index + 1}: ` : "";
      try {
        if (!item || typeof item !== "object") throw new InputError("The row could not be read.");
        const row = item as Record<string, unknown>;
        const energyWh = kwhToWh(row.kwh);
        if (energyWh == null) throw new InputError("Enter kWh like 12.5.");
        return {
          sessionOn: day(row.date, "date"),
          energyWh,
          minutes: wholeNumber(row.minutes, "minutes", 0, 4320),
          amountCents: sessionAmount(row.amount),
          charger: optionalText(row.charger, 40),
          note: noteOf(row.note),
        };
      } catch (error) {
        if (error instanceof InputError) throw new InputError(`${label}${error.message}`);
        throw error;
      }
    });
    const db = c.get("db");
    const user = c.get("user");
    const now = new Date().toISOString();
    const componentId = typeof input.revenueComponentId === "string" && input.revenueComponentId ? input.revenueComponentId : null;
    let componentName = "";
    if (componentId) {
      const component = await db.prepare("SELECT name FROM revenue_components WHERE id = ?").bind(componentId).first<{ name: string }>();
      if (!component) throw new InputError("Choose a revenue component.");
      componentName = component.name;
    }
    const revenueByDay = new Map<string, { id: string; cents: number; wh: number; count: number }>();
    if (componentId) {
      for (const row of rows) {
        const current = revenueByDay.get(row.sessionOn) ?? { id: crypto.randomUUID(), cents: 0, wh: 0, count: 0 };
        current.cents += row.amountCents;
        current.wh += row.energyWh;
        current.count += 1;
        revenueByDay.set(row.sessionOn, current);
      }
    }
    const statements: D1PreparedStatement[] = [];
    let posted = 0;
    for (const [sessionOn, group] of revenueByDay) {
      if (group.cents <= 0) {
        revenueByDay.delete(sessionOn);
        continue;
      }
      const note = `Charging sessions: ${group.count} · ${(group.wh / 1000).toFixed(1)} kWh`;
      statements.push(
        db
          .prepare("INSERT INTO revenues (id, component_id, amount_cents, received_on, note, entered_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)")
          .bind(group.id, componentId, group.cents, sessionOn, note, user.id, now),
        db
          .prepare("INSERT INTO activity (id, entity_kind, entity_id, actor_name, action, detail, created_at) VALUES (?, 'revenue', ?, ?, 'created', ?, ?)")
          .bind(
            crypto.randomUUID(),
            group.id,
            user.name,
            createdDetail([
              { label: "Amount", value: rupees(group.cents) },
              { label: "Date", value: calendarDay(sessionOn) },
              { label: "Component", value: componentName },
              { label: "Note", value: note },
            ]),
            now,
          ),
      );
      posted += 1;
    }
    for (const row of rows) {
      statements.push(
        db
          .prepare(
            `INSERT INTO charge_sessions (id, session_on, energy_wh, minutes, amount_cents, charger, note, revenue_id, entered_by_name, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          )
          .bind(crypto.randomUUID(), row.sessionOn, row.energyWh, row.minutes, row.amountCents, row.charger, row.note, revenueByDay.get(row.sessionOn)?.id ?? null, user.name, now),
      );
    }
    await db.batch(statements);
    return c.json({ created: rows.length, revenuesPosted: posted });
  });

  app.delete("/api/charging/:id", async (c) => {
    const row = await c.get("db").prepare("SELECT revenue_id FROM charge_sessions WHERE id = ?").bind(c.req.param("id")).first<{ revenue_id: string | null }>();
    if (!row) throw new InputError("That session is no longer here.", 404);
    if (row.revenue_id) throw new InputError("That session was posted to revenue, so it stays.");
    await c.get("db").prepare("DELETE FROM charge_sessions WHERE id = ?").bind(c.req.param("id")).run();
    return c.json({ ok: true });
  });
}

type SessionRow = {
  id: string;
  session_on: string;
  energy_wh: number;
  minutes: number;
  amount_cents: number;
  charger: string | null;
  note: string;
  revenue_id: string | null;
  entered_by_name: string;
  created_at: string;
};

import type { Context, Hono } from "hono";
import { accountBalances } from "./accounts";
import { numberOf, shortText } from "./db";
import { buildAlerts, isUnread } from "./reminderAlerts";
import { InputError } from "./errors";
import { addDays } from "./pure";
import { daysBetween, nextDue, REPEATS, type Repeat } from "./reminderDates";
import { istToday } from "./reports";
import { DEFAULT_SETTINGS, optionalAlerts, REMINDER_DAYS, REMINDER_LEAD_DAYS, type OptionalAlert } from "./settingsSchema";
import { billsNeedingAction } from "./station";
import type { AppEnv, BookDb } from "./types";
import { day, jsonObject, noteOf } from "./validate";

const SNOOZE_DAYS = [1, 3, 7];
const VISIBLE = "(r.assignee_id IS NULL OR r.assignee_id = ?)";

type ReminderRow = {
  id: string;
  title: string;
  note: string;
  due_on: string;
  anchor_day: number;
  repeat_every: Repeat;
  assignee_id: string | null;
  assignee_name: string | null;
  snoozed_until: string | null;
  done_at: string | null;
  done_by: string | null;
  done_by_name: string | null;
  created_by: string;
  created_by_name: string | null;
};

const SELECT = `SELECT r.id, r.title, r.note, r.due_on, r.anchor_day, r.repeat_every, r.assignee_id, a.name AS assignee_name,
  r.snoozed_until, r.done_at, r.done_by, d.name AS done_by_name, r.created_by, c.name AS created_by_name
  FROM reminders r
  LEFT JOIN users a ON a.id = r.assignee_id
  LEFT JOIN users d ON d.id = r.done_by
  LEFT JOIN users c ON c.id = r.created_by`;

function windowOf(value: string | undefined, list: readonly number[], fallback: number): number {
  const days = Number(value);
  return list.includes(days) ? days : fallback;
}

function shape(row: ReminderRow, today: string, lead: number, userId: string) {
  const daysLeft = daysBetween(today, row.due_on);
  const snoozedUntil = row.snoozed_until && row.snoozed_until > today ? row.snoozed_until : null;
  const mine = !row.assignee_id || row.assignee_id === userId;
  return {
    id: row.id,
    title: row.title,
    note: row.note,
    dueOn: row.due_on,
    daysLeft,
    repeat: row.repeat_every,
    assigneeId: row.assignee_id,
    assigneeName: row.assignee_name,
    snoozedUntil,
    doneAt: row.done_at,
    doneById: row.done_by,
    doneByName: row.done_by_name,
    createdById: row.created_by,
    createdByName: row.created_by_name ?? "Someone",
    mine,
    active: !row.done_at && !snoozedUntil && daysLeft <= lead,
  };
}

async function find(c: Context<AppEnv>): Promise<ReminderRow> {
  const row = await c
    .get("db")
    .prepare(`${SELECT} WHERE r.id = ? AND ${VISIBLE}`)
    .bind(c.req.param("id"), c.get("user").id)
    .first<ReminderRow>();
  if (!row) throw new InputError("That reminder is no longer here.", 404);
  return row;
}

async function readInput(c: Context<AppEnv>) {
  const input = await jsonObject(c.req.raw);
  const repeat = (input.repeat ?? "none") as Repeat;
  if (!REPEATS.includes(repeat)) throw new InputError("Choose how often this repeats.");
  const assigneeId = typeof input.assigneeId === "string" && input.assigneeId ? input.assigneeId : null;
  if (assigneeId && assigneeId !== c.get("user").id) throw new InputError("A private reminder can only be for you.");
  return {
    title: shortText(input.title, "reminder title", 80),
    note: noteOf(input.note),
    dueOn: day(input.dueOn, "due date"),
    repeat,
    assigneeId,
  };
}

type LedgerRow = { kind: "expense" | "revenue" | "investment"; id: string; day: string; locked: number; needs_review: number };

export async function loadReminders(db: BookDb, userId: string, lead: number, docDays: number, cardDays: number, hidden: readonly OptionalAlert[] = []) {
  const today = istToday();
  const [open, done, bills, docs, ledger, seenRow, balances] = await Promise.all([
    db.prepare(`${SELECT} WHERE ${VISIBLE} AND r.done_at IS NULL ORDER BY r.due_on, r.created_at`).bind(userId).all<ReminderRow>(),
    db.prepare(`${SELECT} WHERE ${VISIBLE} AND r.done_at IS NOT NULL ORDER BY r.done_at DESC LIMIT 20`).bind(userId).all<ReminderRow>(),
    billsNeedingAction(db),
    db
      .prepare(
        `SELECT id, title, expires_on FROM documents
         WHERE archived_at IS NULL AND expires_on IS NOT NULL AND expires_on <= ?
         ORDER BY expires_on`,
      )
      .bind(addDays(today, docDays))
      .all<{ id: string; title: string; expires_on: string }>(),
    db
      .prepare(
        `SELECT kind, id, day, locked, needs_review FROM (
           SELECT 'expense' AS kind, id, spent_on AS day, created_at, locked, needs_review FROM expenses WHERE locked = 0 OR needs_review = 1
           UNION ALL
           SELECT 'revenue', id, received_on, created_at, locked, needs_review FROM revenues WHERE locked = 0 OR needs_review = 1
           UNION ALL
           SELECT 'investment', id, moved_on, created_at, locked, 0 FROM fund_entries WHERE locked = 0
           UNION ALL
           SELECT 'investment', id, invested_on, created_at, locked, needs_review FROM investments WHERE locked = 0 OR needs_review = 1
         ) ORDER BY day, created_at`,
      )
      .all<LedgerRow>(),
    db.prepare("SELECT keys FROM reminder_seen WHERE user_id = ?").bind(userId).first<{ keys: string }>(),
    accountBalances(db),
  ]);
  const reviewIds = ledger.results.filter((row) => Number(row.needs_review) === 1).map((row) => row.id);
  const unlocked = (["expense", "revenue", "investment"] as const)
    .map((kind) => ledger.results.filter((row) => row.kind === kind && Number(row.locked) === 0))
    .filter((rows) => rows.length > 0)
    .map((rows) => ({ kind: rows[0].kind, count: rows.length, firstDay: rows[0].day, firstId: rows[0].id, ids: rows.map((row) => row.id) }));
  const reminders = open.results.map((row) => shape(row, today, lead, userId));
  const documents = docs.results.map((row) => ({ id: row.id, title: row.title, expiresOn: row.expires_on, daysLeft: daysBetween(today, row.expires_on) }));
  const billItems = bills
    .filter((bill) => daysBetween(today, bill.dueOn) <= lead)
    .map((bill) => ({ id: bill.id, name: bill.name, month: bill.month, dueOn: bill.dueOn, daysLeft: daysBetween(today, bill.dueOn), amountCents: bill.amountCents }));
  const cards = balances.accounts
    .filter((account) => account.kind === "card" && account.card?.cycle && account.card.cycle.dueCents > 0 && account.card.cycle.daysLeft <= cardDays)
    .map((account) => ({
      id: account.id,
      name: account.name,
      daysLeft: account.card!.cycle!.daysLeft,
      dueCents: account.card!.cycle!.dueCents,
      dueOn: account.card!.cycle!.dueOn,
    }));
  let seen = new Set<string>();
  try {
    seen = new Set(JSON.parse(seenRow?.keys ?? "[]") as string[]);
  } catch {
    /* treat unreadable state as nothing seen */
  }
  const alerts = buildAlerts({ reminders, bills: billItems, documents, cards, reviews: reviewIds.length, reviewIds, unlocked }).filter((alert) => !hidden.includes(alert.kind as OptionalAlert));
  return {
    alerts,
    body: {
      today,
      lead,
      count: alerts.length,
      unread: alerts.filter((alert) => isUnread(alert, seen)).length,
      alerts: alerts.map(({ seenKeys, ...alert }) => ({ ...alert, unread: seenKeys.some((key) => !seen.has(key)) })),
      reminders,
      done: done.results.map((row) => shape(row, today, lead, userId)),
      documents,
    },
  };
}

export type SharedReminder = { id: string; title: string; dueOn: string };

export function registerReminders(app: Hono<AppEnv>, onShared: (c: Context<AppEnv>, reminder: SharedReminder) => void) {
  app.get("/api/reminders", async (c) => {
    const lead = windowOf(c.req.query("lead"), REMINDER_LEAD_DAYS, DEFAULT_SETTINGS.reminderLeadDays);
    const docDays = windowOf(c.req.query("docs"), REMINDER_DAYS, DEFAULT_SETTINGS.reminderDays);
    const cardDays = windowOf(c.req.query("cards"), [3, 5, 7, 10, 14], DEFAULT_SETTINGS.cardReminderDays);
    const hidden = optionalAlerts((c.req.query("hide") ?? "").split(","));
    return c.json((await loadReminders(c.get("db"), c.get("user").id, lead, docDays, cardDays, hidden)).body);
  });

  app.post("/api/reminders/seen", async (c) => {
    const db = c.get("db");
    const input = await jsonObject(c.req.raw);
    const lead = windowOf(String(input.lead), REMINDER_LEAD_DAYS, DEFAULT_SETTINGS.reminderLeadDays);
    const docDays = windowOf(String(input.docs), REMINDER_DAYS, DEFAULT_SETTINGS.reminderDays);
    const userId = c.get("user").id;
    const { alerts, body } = await loadReminders(db, userId, lead, docDays, DEFAULT_SETTINGS.cardReminderDays);
    const already = new Set(body.alerts.filter((alert) => !alert.unread).map((alert) => alert.key));
    const shown = new Set(Array.isArray(input.keys) ? input.keys.filter((key): key is string => typeof key === "string") : []);
    const keys = alerts.filter((alert) => shown.has(alert.key) || already.has(alert.key)).flatMap((alert) => alert.seenKeys);
    await db
      .prepare("INSERT INTO reminder_seen (user_id, keys) VALUES (?, ?) ON CONFLICT (user_id) DO UPDATE SET keys = excluded.keys")
      .bind(userId, JSON.stringify(keys))
      .run();
    return c.json({ ok: true });
  });

  app.post("/api/reminders", async (c) => {
    const input = await readInput(c);
    const id = crypto.randomUUID();
    await c
      .get("db")
      .prepare(
        `INSERT INTO reminders (id, title, note, due_on, anchor_day, repeat_every, assignee_id, created_by, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(id, input.title, input.note, input.dueOn, Number(input.dueOn.slice(8)), input.repeat, input.assigneeId, c.get("user").id, new Date().toISOString())
      .run();
    if (!input.assigneeId) onShared(c, { id, title: input.title, dueOn: input.dueOn });
    return c.json({ id });
  });

  app.patch("/api/reminders/:id", async (c) => {
    const db = c.get("db");
    const current = await find(c);
    const input = await readInput(c);
    if (input.assigneeId && !current.assignee_id && current.created_by !== c.get("user").id) {
      throw new InputError("Only the person who added this reminder can make it private.");
    }
    const moved = input.dueOn !== current.due_on;
    await db
      .prepare("UPDATE reminders SET title = ?, note = ?, due_on = ?, anchor_day = ?, repeat_every = ?, assignee_id = ?, snoozed_until = ? WHERE id = ?")
      .bind(
        input.title,
        input.note,
        input.dueOn,
        moved ? Number(input.dueOn.slice(8)) : numberOf(current.anchor_day),
        input.repeat,
        input.assigneeId,
        moved ? null : current.snoozed_until,
        current.id,
      )
      .run();
    if (current.assignee_id && !input.assigneeId && !current.done_at) onShared(c, { id: current.id, title: input.title, dueOn: input.dueOn });
    return c.json({ id: current.id });
  });

  app.post("/api/reminders/:id/done", async (c) => {
    const db = c.get("db");
    const current = await find(c);
    if (current.done_at) throw new InputError("That reminder is already done.");
    const input = await jsonObject(c.req.raw);
    if (input.dueOn !== current.due_on) throw new InputError("Someone just changed this reminder. Refresh and try again.", 409);
    const next = current.repeat_every === "none" ? null : nextDue(current.due_on, current.repeat_every, numberOf(current.anchor_day), istToday());
    const result = next
      ? await db.prepare("UPDATE reminders SET due_on = ?, snoozed_until = NULL WHERE id = ? AND due_on = ?").bind(next, current.id, current.due_on).run()
      : await db
          .prepare("UPDATE reminders SET done_at = ?, done_by = ?, snoozed_until = NULL WHERE id = ? AND done_at IS NULL")
          .bind(new Date().toISOString(), c.get("user").id, current.id)
          .run();
    if (!result.meta.changes) throw new InputError("Someone just changed this reminder. Refresh and try again.", 409);
    return c.json({ id: current.id, nextDueOn: next });
  });

  app.post("/api/reminders/:id/reopen", async (c) => {
    const current = await find(c);
    await c.get("db").prepare("UPDATE reminders SET done_at = NULL, done_by = NULL WHERE id = ?").bind(current.id).run();
    return c.json({ id: current.id });
  });

  app.post("/api/reminders/:id/snooze", async (c) => {
    const current = await find(c);
    const days = Number((await jsonObject(c.req.raw)).days);
    if (days !== 0 && !SNOOZE_DAYS.includes(days)) throw new InputError("Choose how long to snooze.");
    const until = days ? addDays(istToday(), days) : null;
    await c.get("db").prepare("UPDATE reminders SET snoozed_until = ? WHERE id = ?").bind(until, current.id).run();
    return c.json({ id: current.id, snoozedUntil: until });
  });

  app.delete("/api/reminders/:id", async (c) => {
    const current = await find(c);
    await c.get("db").prepare("DELETE FROM reminders WHERE id = ?").bind(current.id).run();
    return c.json({ ok: true });
  });
}

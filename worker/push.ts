import type { Context, Hono } from "hono";
import { calendarDay } from "./activity";
import { sessionHash } from "./auth";
import { InputError } from "./errors";
import { loadReminders, type SharedReminder } from "./reminders";
import { parseSettings, summaryDue, type Settings } from "./settingsSchema";
import type { AppEnv, BookDb } from "./types";
import { jsonObject } from "./validate";
import { fromBase64Url, isPushEndpoint, newVapidKeys, sendPush, type PushTarget, type VapidKeys } from "./webPush";

type SubscriptionRow = PushTarget & { user_id: string };

async function vapidKeys(db: BookDb): Promise<VapidKeys> {
  const read = () => db.prepare("SELECT public_key, private_jwk FROM push_keys WHERE id = 1").first<{ public_key: string; private_jwk: string }>();
  let row = await read();
  if (!row) {
    const fresh = await newVapidKeys();
    await db.prepare("INSERT OR IGNORE INTO push_keys (id, public_key, private_jwk) VALUES (1, ?, ?)").bind(fresh.publicKey, JSON.stringify(fresh.privateJwk)).run();
    row = await read();
  }
  if (!row) throw new Error("Push keys missing");
  return { publicKey: row.public_key, privateJwk: JSON.parse(row.private_jwk) as JsonWebKey };
}

function keyOf(value: unknown, length: number): string {
  if (typeof value === "string" && /^[A-Za-z0-9_-]+={0,2}$/.test(value)) {
    const clean = value.replace(/=+$/, "");
    try {
      if (fromBase64Url(clean).length === length) return clean;
    } catch {
      /* fall through */
    }
  }
  throw new InputError("This browser could not be set up for notifications.");
}

async function deliver(db: BookDb, target: PushTarget, payload: unknown, keys: VapidKeys): Promise<boolean> {
  try {
    const status = await sendPush(target, payload, keys);
    if (status === 404 || status === 410) await db.prepare("DELETE FROM push_subscriptions WHERE endpoint = ?").bind(target.endpoint).run();
    else if (status >= 400) console.error("Push failed", status);
    return status < 300;
  } catch (error) {
    console.error("Push failed", error);
    return false;
  }
}

function later(c: Context<AppEnv>, work: () => Promise<void>) {
  const task = work().catch((error) => console.error("Notification failed", error));
  try {
    c.executionCtx.waitUntil(task);
  } catch {
    /* no execution context outside the Worker runtime */
  }
}

async function people(db: BookDb): Promise<{ id: string; name: string; settings: string | null }[]> {
  const { results } = await db.prepare("SELECT id, name, settings FROM users").all<{ id: string; name: string; settings: string | null }>();
  return results;
}

async function notify(
  db: BookDb,
  peopleList: { id: string; settings: string | null }[],
  wants: (settings: Settings) => boolean,
  notice: { title: string; body: string; to: string; tag: string },
) {
  const chosen = peopleList.filter((person) => wants(parseSettings(person.settings)));
  if (!chosen.length) return;
  const { results } = await db
    .prepare(`SELECT endpoint, p256dh, auth, user_id FROM push_subscriptions WHERE user_id IN (${chosen.map(() => "?").join(", ")})`)
    .bind(...chosen.map((person) => person.id))
    .all<SubscriptionRow>();
  if (!results.length) return;
  const keys = await vapidKeys(db);
  await Promise.all(
    chosen.map(async (person) => {
      const settings = parseSettings(person.settings);
      const count = (await loadReminders(db, person.id, settings.reminderLeadDays, settings.reminderDays, settings.cardReminderDays, settings.hiddenAlerts)).alerts.length;
      const payload = { ...notice, badge: count };
      for (const target of results.filter((row) => row.user_id === person.id)) await deliver(db, target, payload, keys);
    }),
  );
}

export function notifySharedReminder(c: Context<AppEnv>, reminder: SharedReminder) {
  const db = c.get("db");
  const actor = c.get("user");
  later(c, async () => {
    const others = (await people(db)).filter((member) => member.id !== actor.id);
    await notify(db, others, (settings) => settings.notifyReminder, {
      title: `${actor.name} added a reminder`,
      body: `${reminder.title} · due ${calendarDay(reminder.dueOn)}`,
      to: `/books/reminders?focus=${encodeURIComponent(reminder.id)}`,
      tag: `mypocket-reminder-${reminder.id}`,
    });
  });
}

export function notifySignIn(c: Context<AppEnv>, userId: string, kind: "in" | "out", where: string) {
  later(c, async () => {
    const db = c.get("db");
    const user = await db.prepare("SELECT settings FROM users WHERE id = ?").bind(userId).first<{ settings: string | null }>();
    if (!user || !parseSettings(user.settings).notifySignIns) return;
    const payload = {
      title: kind === "in" ? "Signed in" : "Signed out",
      body: where || (kind === "in" ? "A device signed in." : "A device signed out."),
      to: "/books/logins",
      tag: `mypocket-signin-${userId}`,
    };
    const { results } = await db.prepare("SELECT endpoint, p256dh, auth, user_id FROM push_subscriptions WHERE user_id = ?").bind(userId).all<SubscriptionRow>();
    if (!results.length) return;
    const keys = await vapidKeys(db);
    for (const target of results) await deliver(db, target, payload, keys);
  });
}

export function notifyTransaction(c: Context<AppEnv>, title: string, body: string, to: string, edited = false) {
  const actor = c.get("user");
  later(c, async () => {
    const others = (await people(c.get("db"))).filter((member) => member.id !== actor.id);
    await notify(c.get("db"), others, (settings) => (edited ? settings.notifyEdits : settings.notifyTransactions), {
      title,
      body,
      to,
      tag: `mypocket-entry-${Date.now()}`,
    });
  });
}

export function notifyReview(c: Context<AppEnv>, title: string, body: string, to: string) {
  const actor = c.get("user");
  later(c, async () => {
    const others = (await people(c.get("db"))).filter((member) => member.id !== actor.id);
    await notify(c.get("db"), others, (settings) => settings.notifyReview, {
      title,
      body,
      to,
      tag: `mypocket-review-${Date.now()}`,
    });
  });
}

export function registerPush(app: Hono<AppEnv>) {
  app.get("/api/push/key", async (c) => c.json({ key: (await vapidKeys(c.get("db"))).publicKey }));

  app.post("/api/push/status", async (c) => {
    const input = await jsonObject(c.req.raw);
    if (!isPushEndpoint(input.endpoint)) return c.json({ on: false });
    const row = await c.get("db").prepare("SELECT user_id FROM push_subscriptions WHERE endpoint = ?").bind(input.endpoint).first<{ user_id: string }>();
    return c.json({ on: row?.user_id === c.get("user").id });
  });

  app.post("/api/push/subscribe", async (c) => {
    const input = await jsonObject(c.req.raw);
    if (!isPushEndpoint(input.endpoint)) throw new InputError("This browser could not be set up for notifications.");
    const keys = input.keys && typeof input.keys === "object" ? (input.keys as Record<string, unknown>) : {};
    await c.get("db").prepare(
      `INSERT INTO push_subscriptions (endpoint, user_id, session_hash, p256dh, auth, created_at)
       VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT (endpoint) DO UPDATE SET user_id = excluded.user_id, session_hash = excluded.session_hash, p256dh = excluded.p256dh, auth = excluded.auth`,
    )
      .bind(input.endpoint, c.get("user").id, await sessionHash(c), keyOf(keys.p256dh, 65), keyOf(keys.auth, 16), new Date().toISOString())
      .run();
    return c.json({ ok: true });
  });

  app.post("/api/push/unsubscribe", async (c) => {
    const input = await jsonObject(c.req.raw);
    if (typeof input.endpoint !== "string") throw new InputError("Choose a device.");
    await c.get("db").prepare("DELETE FROM push_subscriptions WHERE endpoint = ? AND user_id = ?").bind(input.endpoint, c.get("user").id).run();
    return c.json({ ok: true });
  });

  app.post("/api/push/test", async (c) => {
    const input = await jsonObject(c.req.raw);
    if (!isPushEndpoint(input.endpoint)) throw new InputError("Turn on notifications first.");
    const row = await c.get("db").prepare("SELECT endpoint, p256dh, auth FROM push_subscriptions WHERE endpoint = ? AND user_id = ?")
      .bind(input.endpoint, c.get("user").id)
      .first<PushTarget>();
    if (!row) throw new InputError("Turn on notifications first.");
    const ok = await deliver(c.get("db"), row, { title: "My Pocket", body: "Notifications are on for this device.", url: "/books/settings#notifications" }, await vapidKeys(c.get("db")));
    if (!ok) throw new InputError("Could not send a test notification.");
    return c.json({ ok: true });
  });
}

export async function sendDailyReminders(db: BookDb, at = Date.now()): Promise<void> {
  const { results } = await db.prepare("SELECT endpoint, p256dh, auth, user_id FROM push_subscriptions").all<SubscriptionRow>();
  if (!results.length) return;
  const keys = await vapidKeys(db);
  const byUser = new Map<string, SubscriptionRow[]>();
  for (const row of results) byUser.set(row.user_id, [...(byUser.get(row.user_id) ?? []), row]);
  for (const [userId, targets] of byUser) {
    try {
      const user = await db.prepare("SELECT settings FROM users WHERE id = ?").bind(userId).first<{ settings: string | null }>();
      const settings = parseSettings(user?.settings);
      if (!summaryDue(settings, at)) continue;
      const alerts = (await loadReminders(db, userId, settings.reminderLeadDays, settings.reminderDays, settings.cardReminderDays, settings.hiddenAlerts)).alerts;
      if (!alerts.length) continue;
      const payload = {
        title: alerts.length === 1 ? "1 reminder" : `${alerts.length} reminders`,
        body: alerts.slice(0, 3).map((alert) => `${alert.title}${alert.dueOn ? ` · ${alert.status}` : ""}`).join("\n") + (alerts.length > 3 ? `\nand ${alerts.length - 3} more` : ""),
        url: alerts.length === 1 ? alerts[0].to : "/books/reminders",
        badge: alerts.length,
      };
      for (const target of targets) await deliver(db, target, payload, keys);
    } catch (error) {
      console.error("Daily reminders failed", error);
    }
  }
}

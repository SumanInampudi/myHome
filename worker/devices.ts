import type { Context, Hono } from "hono";
import { markEnded, sessionHash } from "./auth";
import { InputError } from "./errors";
import type { AppEnv } from "./types";
import { jsonObject } from "./validate";

export type Device = { device: string; browser: string; kind: "phone" | "tablet" | "desktop"; place: string };

export function describeDevice(ua: string, app = false): Omit<Device, "place"> {
  let device = "Unknown device";
  let kind: Device["kind"] = "desktop";
  if (/iPhone/.test(ua)) [device, kind] = ["iPhone", "phone"];
  else if (/iPad/.test(ua)) [device, kind] = ["iPad", "tablet"];
  else if (/Android/.test(ua)) {
    const model = /Android [\d.]+; ([^;)]+)/.exec(ua)?.[1]?.replace(/ Build\/.*/, "").trim();
    kind = /Mobile/.test(ua) ? "phone" : "tablet";
    device = model && model !== "K" && model.length <= 30 ? `Android · ${model}` : kind === "phone" ? "Android phone" : "Android tablet";
  } else if (/Windows/.test(ua)) device = "Windows PC";
  else if (/CrOS/.test(ua)) device = "Chromebook";
  else if (/Macintosh|Mac OS X/.test(ua)) device = "Mac";
  else if (/Linux/.test(ua)) device = "Linux PC";

  const browser = /Edg(e|A|iOS)?\//.test(ua) ? "Edge"
    : /OPR\/|Opera/.test(ua) ? "Opera"
    : /SamsungBrowser/.test(ua) ? "Samsung Internet"
    : /Firefox|FxiOS/.test(ua) ? "Firefox"
    : /Chrome|CriOS/.test(ua) ? "Chrome"
    : /Safari/.test(ua) ? "Safari"
    : "Browser";
  return { device, browser: app ? "My Pocket app" : browser, kind };
}

export function deviceOf(c: Context<AppEnv>, app: boolean): Device {
  const cf = (c.req.raw as Request & { cf?: { city?: string; region?: string; country?: string } }).cf;
  const place = [cf?.city, cf?.region, cf?.country].filter((part, i, all): part is string => Boolean(part) && all.indexOf(part) === i).join(", ");
  return { ...describeDevice(c.req.header("user-agent") ?? "", app), place: place.slice(0, 120) };
}

type Row = {
  session_id: string; user_id: string; device: string; browser: string; kind: string; place: string;
  signed_in_at: string; last_active_at: string; ended_at: string | null; ended_how: string | null; ended_by_name: string | null;
  expires_at: string | null; token_hash: string | null;
};

const HISTORY = 8;

export async function devicesFor(c: Context<AppEnv>, userIds: string[]) {
  const out = new Map<string, ReturnType<typeof shape>[]>();
  if (!userIds.length) return out;
  const now = new Date().toISOString();
  const mine = await sessionHash(c);
  const { results } = await c.get("db").prepare(
    `SELECT * FROM (
       SELECT d.*, s.expires_at, s.token_hash, ROW_NUMBER() OVER (PARTITION BY d.user_id ORDER BY d.signed_in_at DESC) AS n
       FROM sign_ins d LEFT JOIN sessions s ON s.id = d.session_id
       WHERE d.user_id IN (${userIds.map(() => "?").join(", ")})
     ) WHERE n <= ${HISTORY} OR expires_at > ? ORDER BY signed_in_at DESC`,
  ).bind(...userIds, now).all<Row>();
  for (const row of results) out.set(row.user_id, [...(out.get(row.user_id) ?? []), shape(row, now, mine)]);
  return out;
}

function shape(row: Row, now: string, mine: string) {
  const active = Boolean(row.expires_at && row.expires_at > now);
  return {
    id: row.session_id,
    device: row.device,
    browser: row.browser,
    kind: row.kind,
    place: row.place,
    signedInAt: row.signed_in_at,
    lastActiveAt: row.last_active_at,
    active,
    current: active && row.token_hash === mine,
    endedHow: active ? null : (row.ended_how ?? "idle"),
    endedBy: row.ended_by_name,
  };
}

export function registerDevices(app: Hono<AppEnv>) {
  app.post("/api/logins/sign-out", async (c) => {
    const me = c.get("user");
    const db = c.get("db");
    const body = await jsonObject(c.req.raw);
    const userId = String(body.userId ?? "");
    const sessionId = body.sessionId == null ? null : String(body.sessionId);
    if (userId !== me.id) throw new InputError("You can only sign out your own devices.", 403);
    const mine = await sessionHash(c);
    const where = `user_id = ? AND token_hash != ?${sessionId ? " AND id = ?" : ""}`;
    const binds = sessionId ? [userId, mine, sessionId] : [userId, mine];
    const push = sessionId
      ? db.prepare("DELETE FROM push_subscriptions WHERE user_id = ? AND session_hash IN (SELECT token_hash FROM sessions WHERE id = ? AND token_hash != ?)").bind(userId, sessionId, mine)
      : db.prepare("DELETE FROM push_subscriptions WHERE user_id = ? AND session_hash != ?").bind(userId, mine);
    const [, , removed] = await db.batch([
      markEnded(db, where, binds, "forced", me.name),
      push,
      db.prepare(`DELETE FROM sessions WHERE ${where}`).bind(...binds),
    ]);
    return c.json({ ended: removed.meta.changes ?? 0 });
  });
}

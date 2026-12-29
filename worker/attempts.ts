import type { Context } from "hono";
import { InputError } from "./errors";
import type { AppEnv, BookDb } from "./types";

const WINDOW_MS = 15 * 60 * 1000;
const LOCK_MS = 15 * 60 * 1000;

export const LOGIN_LIMIT = 5;
export const NETWORK_LIMIT = 20;

export function networkOf(c: Context<AppEnv>): string {
  return c.req.header("cf-connecting-ip") || "local";
}

// Sign-in must keep working if the code ships before its migration.
async function unlessMissing<T>(work: () => Promise<T>): Promise<T | null> {
  try {
    return await work();
  } catch (error) {
    if (String(error).includes("no such table")) return null;
    throw error;
  }
}

export async function refuseIfLocked(db: BookDb, keys: string[], now = new Date()): Promise<void> {
  const marks = keys.map(() => "?").join(", ");
  const row = await unlessMissing(() =>
    db
      .prepare(`SELECT MAX(locked_until) AS until FROM login_attempts WHERE key IN (${marks}) AND locked_until > ?`)
      .bind(...keys, now.toISOString())
      .first<{ until: string | null }>(),
  );
  if (!row?.until) return;
  const minutes = Math.max(1, Math.ceil((Date.parse(row.until) - now.getTime()) / 60000));
  throw new InputError(`Too many attempts. Try again in ${minutes} minute${minutes === 1 ? "" : "s"}.`, 429);
}

export async function noteFailure(db: BookDb, key: string, limit: number, now = new Date()): Promise<void> {
  const at = now.toISOString();
  const windowStart = new Date(now.getTime() - WINDOW_MS).toISOString();
  const lockUntil = new Date(now.getTime() + LOCK_MS).toISOString();
  await unlessMissing(() => db.batch([
    db.prepare("DELETE FROM login_attempts WHERE window_started_at < ? AND (locked_until IS NULL OR locked_until < ?)")
      .bind(new Date(now.getTime() - 24 * 60 * 60 * 1000).toISOString(), at),
    db.prepare(
      `INSERT INTO login_attempts (key, failures, window_started_at, locked_until)
       VALUES (?1, 1, ?2, CASE WHEN 1 >= ?4 THEN ?3 ELSE NULL END)
       ON CONFLICT (key) DO UPDATE SET
         failures = CASE WHEN login_attempts.window_started_at < ?5 THEN 1 ELSE login_attempts.failures + 1 END,
         window_started_at = CASE WHEN login_attempts.window_started_at < ?5 THEN ?2 ELSE login_attempts.window_started_at END,
         locked_until = CASE
           WHEN (CASE WHEN login_attempts.window_started_at < ?5 THEN 1 ELSE login_attempts.failures + 1 END) >= ?4 THEN ?3
           ELSE login_attempts.locked_until
         END`,
    ).bind(key, at, lockUntil, limit, windowStart),
  ]));
}

export async function clearAttempts(db: BookDb, key: string): Promise<void> {
  await unlessMissing(() => db.prepare("DELETE FROM login_attempts WHERE key = ?").bind(key).run());
}

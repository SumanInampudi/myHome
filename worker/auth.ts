import type { Context } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import type { AppEnv, BookDb, SessionUser } from "./types";

type Device = { device: string; browser: string; kind: string; place: string };

const COOKIE = "evleaf_session";
const DAYS = 30;
/** Ten idle minutes, plus a minute because the app reports activity at most once a minute. */
const IDLE_MS = 11 * 60 * 1000;
const idleEnd = (now = Date.now()) => new Date(now + IDLE_MS).toISOString();
// Workers reject PBKDF2 iteration counts above 100,000.
const ITERATIONS = 100_000;

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(copy).set(bytes);
  return copy;
}

function bytesToB64(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function b64ToBytes(value: string): Uint8Array {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return bytes;
}

async function derive(password: string, salt: Uint8Array, iterations: number, bits: number): Promise<ArrayBuffer> {
  const key = await crypto.subtle.importKey("raw", toArrayBuffer(new TextEncoder().encode(password)), "PBKDF2", false, [
    "deriveBits",
  ]);
  return crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt: toArrayBuffer(salt), iterations },
    key,
    bits,
  );
}

export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const bits = await derive(password, salt, ITERATIONS, 256);
  return `pbkdf2$${ITERATIONS}$${bytesToB64(salt)}$${bytesToB64(new Uint8Array(bits))}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [scheme, rounds, saltB64, hashB64] = stored.split("$");
  if (scheme !== "pbkdf2" || !rounds || !saltB64 || !hashB64) return false;
  const iterations = Number(rounds);
  if (!Number.isInteger(iterations) || iterations < 10_000 || iterations > 100_000) return false;
  const expected = b64ToBytes(hashB64);
  const actual = new Uint8Array(await derive(password, b64ToBytes(saltB64), iterations, expected.length * 8));
  if (actual.length !== expected.length) return false;
  let diff = 0;
  for (let index = 0; index < actual.length; index += 1) diff |= actual[index] ^ expected[index];
  return diff === 0;
}

export function safeEqual(left: string, right: string): boolean {
  const encoder = new TextEncoder();
  const a = encoder.encode(left);
  const b = encoder.encode(right);
  const length = Math.max(a.length, b.length);
  let diff = a.length ^ b.length;
  for (let index = 0; index < length; index += 1) diff |= (a[index] ?? 0) ^ (b[index] ?? 0);
  return diff === 0;
}

function newToken(): string {
  return bytesToB64(crypto.getRandomValues(new Uint8Array(32)))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replaceAll("=", "");
}

async function sha256(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", toArrayBuffer(new TextEncoder().encode(value)));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

function cookieOptions(url: string) {
  return {
    httpOnly: true,
    secure: new URL(url).protocol === "https:",
    sameSite: "Lax" as const,
    path: "/",
    maxAge: DAYS * 24 * 60 * 60,
  };
}

export async function startSession(c: Context<AppEnv>, userId: string, device?: Device): Promise<void> {
  const token = newToken();
  const now = new Date();
  const id = crypto.randomUUID();
  const db = c.get("db");
  const statements = [
    db.prepare("DELETE FROM sessions WHERE user_id = ? AND expires_at <= ?").bind(userId, now.toISOString()),
    db.prepare(
      "INSERT INTO sessions (id, user_id, token_hash, expires_at, created_at) VALUES (?, ?, ?, ?, ?)",
    ).bind(id, userId, await sha256(token), idleEnd(now.getTime()), now.toISOString()),
    db.prepare("UPDATE users SET last_login_at = ? WHERE id = ?").bind(now.toISOString(), userId),
  ];
  if (device) statements.push(...recordSignIn(db, id, userId, device, now.toISOString()));
  await db.batch(statements);
  setCookie(c, COOKIE, token, cookieOptions(c.req.url));
}

export async function readSession(c: Context<AppEnv>): Promise<SessionUser | null> {
  const token = getCookie(c, COOKIE);
  if (!token) return null;
  const row = await c.get("db").prepare(
    `SELECT u.id AS id, u.name AS name, u.email AS email
     FROM sessions s
     JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = ? AND s.expires_at > ?`,
  )
    .bind(await sha256(token), new Date().toISOString())
    .first<SessionUser>();
  return row ?? null;
}

/** Whether this browser held a session that has since run out. */
export function hadSession(c: Context<AppEnv>): boolean {
  return Boolean(getCookie(c, COOKIE));
}

export async function extendSession(c: Context<AppEnv>): Promise<void> {
  const db = c.get("db");
  const hash = await sessionHash(c);
  const now = new Date().toISOString();
  await db.batch([
    db.prepare("UPDATE sessions SET expires_at = ? WHERE token_hash = ? AND expires_at > ?").bind(idleEnd(), hash, now),
    db.prepare("UPDATE sign_ins SET last_active_at = ? WHERE session_id IN (SELECT id FROM sessions WHERE token_hash = ?)").bind(now, hash),
  ]);
}

export async function sessionHash(c: Context<AppEnv>): Promise<string> {
  return sha256(getCookie(c, COOKIE) ?? "");
}

/** Ends every session of this person except the one making the request. */
export async function endOtherSessions(c: Context<AppEnv>, userId: string): Promise<number> {
  const token = getCookie(c, COOKIE) ?? "";
  const now = new Date().toISOString();
  const hash = await sha256(token);
  const db = c.get("db");
  const count = await db
    .prepare("SELECT COUNT(*) AS n FROM sessions WHERE user_id = ? AND token_hash != ? AND expires_at > ?")
    .bind(userId, hash, now)
    .first<{ n: number }>();
  await db.batch([
    markEnded(db, "user_id = ? AND token_hash != ?", [userId, hash], "forced", c.get("user").name),
    db.prepare("DELETE FROM sessions WHERE user_id = ? AND token_hash != ?").bind(userId, hash),
    db.prepare("DELETE FROM push_subscriptions WHERE user_id = ? AND session_hash != ?").bind(userId, hash),
  ]);
  return Number(count?.n ?? 0);
}

/** Signing out stops this device's notifications; an idle timeout keeps them. */
export async function endSession(c: Context<AppEnv>, idle = false): Promise<void> {
  const token = getCookie(c, COOKIE);
  if (token) {
    const hash = await sha256(token);
    const db = c.get("db");
    await db.batch([
      markEnded(db, "token_hash = ?", [hash], idle ? "idle" : "signed_out"),
      db.prepare("DELETE FROM sessions WHERE token_hash = ?").bind(hash),
    ]);
    if (!idle) await db.prepare("DELETE FROM push_subscriptions WHERE session_hash = ?").bind(hash).run();
  }
  deleteCookie(c, COOKIE, { path: "/" });
}

const KEEP_DAYS = 90;

function recordSignIn(db: BookDb, sessionId: string, userId: string, device: Device, at: string): D1PreparedStatement[] {
  const cutoff = new Date(Date.parse(at) - KEEP_DAYS * 86_400_000).toISOString();
  return [
    db.prepare("DELETE FROM sign_ins WHERE user_id = ? AND signed_in_at < ?").bind(userId, cutoff),
    db.prepare("INSERT INTO sign_ins (session_id, user_id, device, browser, kind, place, signed_in_at, last_active_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
      .bind(sessionId, userId, device.device, device.browser, device.kind, device.place, at, at),
  ];
}

/** Marks the sign-ins behind these sessions as ended. Run before deleting the sessions. */
export function markEnded(db: BookDb, where: string, binds: unknown[], how: "signed_out" | "idle" | "forced", by: string | null = null): D1PreparedStatement {
  return db.prepare(`UPDATE sign_ins SET ended_at = ?, ended_how = ?, ended_by_name = ? WHERE ended_at IS NULL AND session_id IN (SELECT id FROM sessions WHERE ${where})`)
    .bind(new Date().toISOString(), how, by, ...binds);
}

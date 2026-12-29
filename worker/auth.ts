import type { Context } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import type { AppEnv, SessionUser } from "./types";

const COOKIE = "evleaf_session";
const DAYS = 30;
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

export async function startSession(c: Context<AppEnv>, userId: string): Promise<void> {
  const token = newToken();
  const now = new Date();
  const expires = new Date(now.getTime() + DAYS * 24 * 60 * 60 * 1000);
  await c.get("db").prepare(
    "INSERT INTO sessions (id, user_id, token_hash, expires_at, created_at) VALUES (?, ?, ?, ?, ?)",
  )
    .bind(crypto.randomUUID(), userId, await sha256(token), expires.toISOString(), now.toISOString())
    .run();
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
  await db.prepare("DELETE FROM sessions WHERE user_id = ? AND token_hash != ?").bind(userId, hash).run();
  return Number(count?.n ?? 0);
}

export async function endSession(c: Context<AppEnv>): Promise<void> {
  const token = getCookie(c, COOKIE);
  if (token) {
    await c.get("db").prepare("DELETE FROM sessions WHERE token_hash = ?").bind(await sha256(token)).run();
  }
  deleteCookie(c, COOKIE, { path: "/" });
}

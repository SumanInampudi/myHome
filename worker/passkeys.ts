import type { Context, Hono } from "hono";
import { LOGIN_LIMIT, NETWORK_LIMIT, clearAttempts, networkOf, noteFailure, refuseIfLocked } from "./attempts";
import { startSession, verifyPassword } from "./auth";
import { deviceOf } from "./devices";
import { InputError } from "./errors";
import { avatarOf } from "./profile";
import { notifySignIn } from "./push";
import { parseSettings } from "./settingsSchema";
import type { AppEnv, BookDb } from "./types";
import { jsonObject } from "./validate";

const CHALLENGE_MS = 5 * 60 * 1000;
const MAX_PASSKEYS = 10;
const ES256 = -7;
const RS256 = -257;
const FAILED = "Face ID sign-in did not work. Try again or use your password.";

type Bytes = Uint8Array<ArrayBuffer>;

function b64url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}

function fromB64url(value: unknown, max = 8192): Bytes {
  if (typeof value !== "string" || !value || value.length > max || !/^[A-Za-z0-9_-]+$/.test(value)) throw new InputError(FAILED);
  const binary = atob(value.replaceAll("-", "+").replaceAll("_", "/") + "=".repeat((4 - (value.length % 4)) % 4));
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) out[i] = binary.charCodeAt(i);
  return out;
}

async function sha256(bytes: Bytes): Promise<Bytes> {
  return new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
}

const utf8 = (text: string): Bytes => new TextEncoder().encode(text) as Bytes;

function same(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) diff |= a[i] ^ b[i];
  return diff === 0;
}

type Cbor = number | string | boolean | null | Bytes | Cbor[] | Map<number | string, Cbor>;

/** Just enough CBOR to read a WebAuthn attestation and its public key. */
function readCbor(bytes: Bytes, start = 0, depth = 0): [Cbor, number] {
  if (depth > 8 || start >= bytes.length) throw new InputError(FAILED);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const head = bytes[start];
  const major = head >> 5;
  const info = head & 31;
  let at = start + 1;
  const need = (n: number) => {
    if (at + n > bytes.length) throw new InputError(FAILED);
  };
  let length = info;
  if (info === 24) { need(1); length = bytes[at]; at += 1; }
  else if (info === 25) { need(2); length = view.getUint16(at); at += 2; }
  else if (info === 26) { need(4); length = view.getUint32(at); at += 4; }
  else if (info > 26) throw new InputError(FAILED);
  switch (major) {
    case 0: return [length, at];
    case 1: return [-1 - length, at];
    case 2: need(length); return [bytes.slice(at, at + length), at + length];
    case 3: need(length); return [new TextDecoder().decode(bytes.subarray(at, at + length)), at + length];
    case 4: {
      const list: Cbor[] = [];
      for (let i = 0; i < length; i += 1) {
        const [item, next] = readCbor(bytes, at, depth + 1);
        list.push(item);
        at = next;
      }
      return [list, at];
    }
    case 5: {
      const map = new Map<number | string, Cbor>();
      for (let i = 0; i < length; i += 1) {
        const [key, mid] = readCbor(bytes, at, depth + 1);
        const [value, next] = readCbor(bytes, mid, depth + 1);
        if (typeof key === "number" || typeof key === "string") map.set(key, value);
        at = next;
      }
      return [map, at];
    }
    case 7: return [info === 20 ? false : info === 21 ? true : null, at];
    default: throw new InputError(FAILED);
  }
}

const bytesOf = (value: Cbor | undefined): Bytes => {
  if (!(value instanceof Uint8Array)) throw new InputError(FAILED);
  return value;
};

function relyingParty(c: Context<AppEnv>) {
  const url = new URL(c.req.url);
  return { origin: url.origin, rpId: url.hostname };
}

function mobileDevice(c: Context<AppEnv>, input: Record<string, unknown>) {
  const device = deviceOf(c, input.app === true);
  // iPads ask for the desktop site by default.
  const ipad = device.device === "Mac" && input.ipad === true;
  if (device.kind === "desktop" && !ipad) throw new InputError("Face ID sign-in is only available on phones and tablets.", 403);
  return ipad ? { ...device, device: "iPad", kind: "tablet" as const } : device;
}

async function newChallenge(db: BookDb, purpose: "add" | "login", userId: string | null) {
  const id = crypto.randomUUID();
  const challenge = b64url(crypto.getRandomValues(new Uint8Array(32)));
  const now = Date.now();
  await db.batch([
    db.prepare("DELETE FROM passkey_challenges WHERE expires_at <= ?").bind(new Date(now).toISOString()),
    db.prepare("INSERT INTO passkey_challenges (id, challenge, user_id, purpose, expires_at) VALUES (?, ?, ?, ?, ?)")
      .bind(id, challenge, userId, purpose, new Date(now + CHALLENGE_MS).toISOString()),
  ]);
  return { challengeId: id, challenge };
}

async function takeChallenge(db: BookDb, id: unknown, purpose: "add" | "login", userId: string | null): Promise<string> {
  if (typeof id !== "string") throw new InputError(FAILED);
  const row = await db.prepare("DELETE FROM passkey_challenges WHERE id = ? RETURNING challenge, user_id, purpose, expires_at")
    .bind(id)
    .first<{ challenge: string; user_id: string | null; purpose: string; expires_at: string }>();
  if (!row || row.purpose !== purpose || row.user_id !== userId || row.expires_at <= new Date().toISOString()) {
    throw new InputError("That request expired. Try again.");
  }
  return row.challenge;
}

function checkClientData(raw: Bytes, type: string, challenge: string, origin: string) {
  let data: { type?: unknown; challenge?: unknown; origin?: unknown; crossOrigin?: unknown };
  try {
    data = JSON.parse(new TextDecoder().decode(raw));
  } catch {
    throw new InputError(FAILED);
  }
  if (!data || data.type !== type || data.challenge !== challenge || data.origin !== origin || data.crossOrigin === true) throw new InputError(FAILED);
}

async function checkAuthData(auth: Bytes, rpId: string): Promise<{ flags: number; counter: number }> {
  if (auth.length < 37) throw new InputError(FAILED);
  if (!same(auth.subarray(0, 32), await sha256(utf8(rpId)))) throw new InputError(FAILED);
  const flags = auth[32];
  // User present and user verified.
  if (!(flags & 0x01) || !(flags & 0x04)) throw new InputError("Your phone did not confirm it's you. Try again.");
  return { flags, counter: new DataView(auth.buffer, auth.byteOffset, auth.byteLength).getUint32(33) };
}

function keyParams(alg: number) {
  return alg === ES256 ? { name: "ECDSA", namedCurve: "P-256" } : { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" };
}

async function importCose(cose: Cbor): Promise<{ alg: number; spki: string }> {
  if (!(cose instanceof Map)) throw new InputError(FAILED);
  const alg = cose.get(3);
  let jwk: JsonWebKey;
  if (alg === ES256 && cose.get(1) === 2 && cose.get(-1) === 1) {
    jwk = { kty: "EC", crv: "P-256", x: b64url(bytesOf(cose.get(-2))), y: b64url(bytesOf(cose.get(-3))), ext: true };
  } else if (alg === RS256 && cose.get(1) === 3) {
    jwk = { kty: "RSA", n: b64url(bytesOf(cose.get(-1))), e: b64url(bytesOf(cose.get(-2))), alg: "RS256", ext: true };
  } else {
    throw new InputError("This phone's sign-in method is not supported.");
  }
  try {
    const key = await crypto.subtle.importKey("jwk", jwk, keyParams(alg), true, ["verify"]);
    return { alg, spki: b64url(new Uint8Array((await crypto.subtle.exportKey("spki", key)) as ArrayBuffer)) };
  } catch {
    throw new InputError(FAILED);
  }
}

/** WebAuthn sends ECDSA signatures as DER; Web Crypto wants r and s side by side. */
function derToRaw(der: Bytes): Bytes {
  if (der[0] !== 0x30) throw new InputError(FAILED);
  let at = der[1] & 0x80 ? 3 : 2;
  const out = new Uint8Array(64);
  for (let part = 0; part < 2; part += 1) {
    if (der[at] !== 0x02) throw new InputError(FAILED);
    const length = der[at + 1];
    let value = der.subarray(at + 2, at + 2 + length);
    at += 2 + length;
    while (value.length > 32 && value[0] === 0) value = value.subarray(1);
    if (value.length > 32) throw new InputError(FAILED);
    out.set(value, part * 32 + 32 - value.length);
  }
  return out;
}

type PasskeyRow = { id: string; user_id: string; public_key: string; alg: number; counter: number; device: string; created_at: string; last_used_at: string | null };

async function listFor(db: BookDb, userId: string) {
  const { results } = await db.prepare("SELECT id, device, created_at, last_used_at FROM passkeys WHERE user_id = ? ORDER BY created_at DESC").bind(userId).all<PasskeyRow>();
  return results.map((row) => ({ id: row.id, device: row.device, createdAt: row.created_at, lastUsedAt: row.last_used_at }));
}

export function registerPasskeys(app: Hono<AppEnv>) {
  app.get("/api/passkeys", async (c) => c.json({ passkeys: await listFor(c.get("db"), c.get("user").id) }));

  app.post("/api/passkeys/options", async (c) => {
    const db = c.get("db");
    const user = c.get("user");
    const input = await jsonObject(c.req.raw);
    mobileDevice(c, input);
    const key = `passkey-add:${user.id}`;
    await refuseIfLocked(db, [key]);
    const row = await db.prepare("SELECT password_hash FROM users WHERE id = ?").bind(user.id).first<{ password_hash: string }>();
    if (!row || typeof input.password !== "string" || !(await verifyPassword(input.password, row.password_hash))) {
      await noteFailure(db, key, LOGIN_LIMIT);
      throw new InputError("That password does not match.");
    }
    await clearAttempts(db, key);
    const existing = await listFor(db, user.id);
    if (existing.length >= MAX_PASSKEYS) throw new InputError("Remove an older phone before adding another.");
    return c.json({
      ...(await newChallenge(db, "add", user.id)),
      rpId: relyingParty(c).rpId,
      user: { id: b64url(utf8(user.id)), name: user.email, displayName: user.name },
      exclude: existing.map((item) => item.id),
    });
  });

  app.post("/api/passkeys", async (c) => {
    const db = c.get("db");
    const user = c.get("user");
    const input = await jsonObject(c.req.raw);
    const device = mobileDevice(c, input);
    const { origin, rpId } = relyingParty(c);
    const challenge = await takeChallenge(db, input.challengeId, "add", user.id);
    checkClientData(fromB64url(input.clientData), "webauthn.create", challenge, origin);
    const [attestation] = readCbor(fromB64url(input.attestation, 16384));
    if (!(attestation instanceof Map)) throw new InputError(FAILED);
    const auth = bytesOf(attestation.get("authData"));
    const { flags, counter } = await checkAuthData(auth, rpId);
    if (!(flags & 0x40) || auth.length < 55) throw new InputError(FAILED);
    const idLength = (auth[53] << 8) | auth[54];
    const idEnd = 55 + idLength;
    if (!idLength || idEnd >= auth.length) throw new InputError(FAILED);
    const id = b64url(auth.subarray(55, idEnd));
    const [cose] = readCbor(auth, idEnd);
    const { alg, spki } = await importCose(cose);
    const result = await db.prepare("INSERT OR IGNORE INTO passkeys (id, user_id, public_key, alg, counter, device, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)")
      .bind(id, user.id, spki, alg, counter, device.device, new Date().toISOString())
      .run();
    if (!result.meta.changes) throw new InputError("This phone is already set up.", 409);
    return c.json({ id, passkeys: await listFor(db, user.id) });
  });

  app.post("/api/passkeys/remove", async (c) => {
    const db = c.get("db");
    const user = c.get("user");
    const input = await jsonObject(c.req.raw);
    if (typeof input.id !== "string") throw new InputError("Choose a phone to remove.");
    await db.prepare("DELETE FROM passkeys WHERE id = ? AND user_id = ?").bind(input.id, user.id).run();
    return c.json({ passkeys: await listFor(db, user.id) });
  });

  app.post("/api/auth/login/passkey/options", async (c) => {
    const db = c.get("db");
    const input = await jsonObject(c.req.raw);
    mobileDevice(c, input);
    await refuseIfLocked(db, [`net:${networkOf(c)}`]);
    return c.json({ ...(await newChallenge(db, "login", null)), rpId: relyingParty(c).rpId });
  });

  app.post("/api/auth/login/passkey", async (c) => {
    const db = c.get("db");
    const input = await jsonObject(c.req.raw);
    const device = mobileDevice(c, input);
    const networkKey = `net:${networkOf(c)}`;
    await refuseIfLocked(db, [networkKey]);
    const { origin, rpId } = relyingParty(c);
    const challenge = await takeChallenge(db, input.challengeId, "login", null);
    const id = typeof input.id === "string" ? input.id : "";
    const passkey = await db.prepare("SELECT * FROM passkeys WHERE id = ?").bind(id).first<PasskeyRow>();
    if (!passkey) {
      await noteFailure(db, networkKey, NETWORK_LIMIT);
      throw new InputError("Face ID is not set up for this phone. Sign in with your password and turn it on in Settings.", 404);
    }
    try {
      const clientData = fromB64url(input.clientData);
      const auth = fromB64url(input.authData);
      const signature = fromB64url(input.signature);
      checkClientData(clientData, "webauthn.get", challenge, origin);
      const { counter } = await checkAuthData(auth, rpId);
      if (typeof input.userHandle === "string" && input.userHandle && !same(fromB64url(input.userHandle), utf8(passkey.user_id))) throw new InputError(FAILED);
      const alg = Number(passkey.alg);
      const key = await crypto.subtle.importKey("spki", fromB64url(passkey.public_key), keyParams(alg), false, ["verify"]);
      const signed = new Uint8Array(auth.length + 32);
      signed.set(auth);
      signed.set(await sha256(clientData), auth.length);
      const ok = await crypto.subtle.verify(alg === ES256 ? { name: "ECDSA", hash: "SHA-256" } : { name: "RSASSA-PKCS1-v1_5" }, key, alg === ES256 ? derToRaw(signature) : signature, signed);
      if (!ok) throw new InputError(FAILED);
      if (counter > 0 && Number(passkey.counter) > 0 && counter <= Number(passkey.counter)) throw new InputError(FAILED);
      await db.prepare("UPDATE passkeys SET counter = ?, last_used_at = ? WHERE id = ?").bind(counter, new Date().toISOString(), id).run();
    } catch (error) {
      await noteFailure(db, networkKey, NETWORK_LIMIT);
      throw error instanceof InputError ? error : new InputError(FAILED);
    }
    const row = await db.prepare("SELECT id, name, email, avatar_key, settings FROM users WHERE id = ?")
      .bind(passkey.user_id)
      .first<{ id: string; name: string; email: string; avatar_key: string | null; settings: string | null }>();
    if (!row) throw new InputError(FAILED);
    await startSession(c, row.id, device);
    notifySignIn(c, row.id, "in", `${device.device} · ${device.browser}`);
    return c.json({ user: { id: row.id, name: row.name, email: row.email, avatar: avatarOf(row.avatar_key), settings: parseSettings(row.settings) } });
  });
}

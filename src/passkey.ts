import { api, ApiError } from "./api";
import type { User } from "./types";

export type Passkey = { id: string; device: string; createdAt: string; lastUsedAt: string | null };
type Saved = { id: string; userId: string; name: string };
type Options = { challengeId: string; challenge: string; rpId: string };

const KEY = "mypocket-passkey";
const TIMEOUT = 60_000;

const ua = () => navigator.userAgent;
const isIpad = () => /iPad/.test(ua()) || (/Macintosh/.test(ua()) && navigator.maxTouchPoints > 1);

export function isMobileDevice(): boolean {
  return /iPhone|Android/.test(ua()) || isIpad();
}

export function unlockName(): string {
  return /iPhone/.test(ua()) || isIpad() ? "Face ID" : "fingerprint or face unlock";
}

function device() {
  return {
    app: window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true,
    ipad: isIpad(),
  };
}

export async function passkeySupported(): Promise<boolean> {
  if (!isMobileDevice() || !window.isSecureContext || typeof PublicKeyCredential === "undefined") return false;
  try {
    return await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
  } catch {
    return false;
  }
}

export function savedPasskey(): Saved | null {
  try {
    const value = JSON.parse(localStorage.getItem(KEY) ?? "null") as Saved | null;
    return value && typeof value.id === "string" ? value : null;
  } catch {
    return null;
  }
}

function remember(value: Saved | null) {
  try {
    if (value) localStorage.setItem(KEY, JSON.stringify(value));
    else localStorage.removeItem(KEY);
  } catch {
    /* The phone simply won't be remembered. */
  }
}

function encode(buffer: ArrayBuffer): string {
  let binary = "";
  for (const byte of new Uint8Array(buffer)) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}

function decode(text: string): ArrayBuffer {
  const binary = atob(text.replaceAll("-", "+").replaceAll("_", "/") + "=".repeat((4 - (text.length % 4)) % 4));
  return Uint8Array.from(binary, (char) => char.charCodeAt(0)).buffer;
}

const post = <T>(path: string, body: object = {}) => api<T>(path, { method: "POST", body: JSON.stringify({ ...device(), ...body }) });

/** Thrown when the person closes the phone's prompt. */
export class PasskeyCancelled extends Error {}

async function prompt(run: () => Promise<Credential | null>): Promise<PublicKeyCredential> {
  try {
    const credential = await run();
    if (!credential) throw new PasskeyCancelled();
    return credential as PublicKeyCredential;
  } catch (err) {
    if (err instanceof DOMException && (err.name === "NotAllowedError" || err.name === "AbortError")) throw new PasskeyCancelled();
    if (err instanceof DOMException && err.name === "InvalidStateError") throw new Error(`${unlockName()} is already set up on this phone.`);
    throw err;
  }
}

export async function listPasskeys(): Promise<Passkey[]> {
  return (await api<{ passkeys: Passkey[] }>("/api/passkeys")).passkeys;
}

export async function addPasskey(user: User, password: string): Promise<Passkey[]> {
  const options = await post<Options & { user: { id: string; name: string; displayName: string }; exclude: string[] }>("/api/passkeys/options", { password });
  const credential = await prompt(() =>
    navigator.credentials.create({
      publicKey: {
        challenge: decode(options.challenge),
        rp: { id: options.rpId, name: "My Pocket" },
        user: { id: decode(options.user.id), name: options.user.name, displayName: options.user.displayName },
        pubKeyCredParams: [{ type: "public-key", alg: -7 }, { type: "public-key", alg: -257 }],
        authenticatorSelection: { authenticatorAttachment: "platform", residentKey: "required", requireResidentKey: true, userVerification: "required" },
        excludeCredentials: options.exclude.map((id) => ({ type: "public-key", id: decode(id) })),
        attestation: "none",
        timeout: TIMEOUT,
      },
    }),
  );
  const response = credential.response as AuthenticatorAttestationResponse;
  const saved = await post<{ id: string; passkeys: Passkey[] }>("/api/passkeys", {
    challengeId: options.challengeId,
    clientData: encode(response.clientDataJSON),
    attestation: encode(response.attestationObject),
  });
  remember({ id: saved.id, userId: user.id, name: user.name });
  return saved.passkeys;
}

export async function removePasskey(id: string): Promise<Passkey[]> {
  const { passkeys } = await post<{ passkeys: Passkey[] }>("/api/passkeys/remove", { id });
  if (savedPasskey()?.id === id) remember(null);
  return passkeys;
}

export function forgetPasskey() {
  remember(null);
}

let ready: { options: Promise<Options>; at: number } | null = null;

/** Fetches a challenge ahead of time, so the phone's prompt opens straight from the tap. */
export function preparePasskeyLogin(): Promise<Options> {
  if (!ready || Date.now() - ready.at > 3 * 60_000) {
    const options = post<Options>("/api/auth/login/passkey/options");
    const entry = { options, at: Date.now() };
    ready = entry;
    options.catch(() => {
      if (ready === entry) ready = null;
    });
  }
  return ready.options;
}

const SIGNED_OUT = "mypocket-signed-out";

/** After a manual sign-out, the next login screen waits for a tap. */
export function holdAutoPasskey() {
  try {
    sessionStorage.setItem(SIGNED_OUT, "1");
  } catch {
    // Storage may be unavailable.
  }
}

export function autoPasskeyHeld() {
  try {
    return sessionStorage.getItem(SIGNED_OUT) === "1";
  } catch {
    return false;
  }
}

export function releaseAutoPasskey() {
  try {
    sessionStorage.removeItem(SIGNED_OUT);
  } catch {
    // Storage may be unavailable.
  }
}

let asking: AbortController | null = null;

/** Closes a pending phone prompt. */
export function cancelPasskeyLogin() {
  asking?.abort();
}

export async function passkeyLogin(choose = false): Promise<User> {
  const controller = new AbortController();
  asking = controller;
  const pending = preparePasskeyLogin();
  ready = null;
  const options = await pending;
  if (controller.signal.aborted) throw new PasskeyCancelled();
  const saved = choose ? null : savedPasskey();
  const credential = await prompt(() =>
    navigator.credentials.get({
      signal: controller.signal,
      publicKey: {
        challenge: decode(options.challenge),
        rpId: options.rpId,
        allowCredentials: saved ? [{ type: "public-key", id: decode(saved.id), transports: ["internal"] }] : [],
        userVerification: "required",
        timeout: TIMEOUT,
      },
    }),
  ).finally(() => {
    if (asking === controller) asking = null;
  });
  const response = credential.response as AuthenticatorAssertionResponse;
  const id = encode(credential.rawId);
  try {
    const { user } = await post<{ user: User }>("/api/auth/login/passkey", {
      challengeId: options.challengeId,
      id,
      clientData: encode(response.clientDataJSON),
      authData: encode(response.authenticatorData),
      signature: encode(response.signature),
      userHandle: response.userHandle ? encode(response.userHandle) : "",
    });
    remember({ id, userId: user.id, name: user.name });
    return user;
  } catch (err) {
    if (err instanceof ApiError && err.status === 404) remember(null);
    throw err;
  }
}

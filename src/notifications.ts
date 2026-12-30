import { api } from "./api";

type BadgeNavigator = Navigator & { setAppBadge?: (count?: number) => Promise<void>; clearAppBadge?: () => Promise<void>; standalone?: boolean };

export function setAppBadge(count: number) {
  const nav = navigator as BadgeNavigator;
  if (!nav.setAppBadge) return;
  const result = count > 0 ? nav.setAppBadge(count) : nav.clearAppBadge?.();
  result?.catch(() => undefined);
}

export type PushSupport = "ready" | "install" | "unsupported" | "blocked";

export function pushSupport(): PushSupport {
  const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const installed = window.matchMedia("(display-mode: standalone)").matches || (navigator as BadgeNavigator).standalone === true;
  if (ios && !installed) return "install";
  if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) return "unsupported";
  return Notification.permission === "denied" ? "blocked" : "ready";
}

async function registration(): Promise<ServiceWorkerRegistration> {
  await navigator.serviceWorker.register("/sw.js");
  return navigator.serviceWorker.ready;
}

async function subscription(): Promise<PushSubscription | null> {
  if (!("serviceWorker" in navigator) || !("PushManager" in window)) return null;
  const existing = (await navigator.serviceWorker.getRegistration()) ?? (await navigator.serviceWorker.getRegistration("/"));
  if (existing) return (await existing.pushManager.getSubscription()) ?? null;
  try {
    const worker = await registration();
    return (await worker.pushManager.getSubscription()) ?? null;
  } catch {
    return null;
  }
}

const post = <T>(path: string, body: unknown) => api<T>(path, { method: "POST", body: JSON.stringify(body) });
const PUSH_WANTED = "mypocket-push-wanted";

function pushChoice(): "on" | "off" | "unknown" {
  try {
    const value = localStorage.getItem(PUSH_WANTED);
    if (value === "1") return "on";
    if (value === "0") return "off";
    return "unknown";
  } catch {
    return "unknown";
  }
}

function rememberPush(on: boolean) {
  try {
    localStorage.setItem(PUSH_WANTED, on ? "1" : "0");
  } catch {
    /* This device can still restore from the browser subscription. */
  }
}

export async function pushEnabled(): Promise<boolean> {
  const current = await subscription();
  if (!current) return false;
  const on = (await post<{ on: boolean }>("/api/push/status", { endpoint: current.endpoint })).on;
  if (on) rememberPush(true);
  return on;
}

function keyBytes(key: string): Uint8Array<ArrayBuffer> {
  const padded = key.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (key.length % 4)) % 4);
  return Uint8Array.from(atob(padded), (char) => char.charCodeAt(0));
}

export async function enablePush(): Promise<void> {
  if (Notification.permission !== "granted") {
    const permission = await Notification.requestPermission();
    if (permission !== "granted") throw new Error("Notifications were not allowed.");
  }
  const worker = await registration();
  const { key } = await api<{ key: string }>("/api/push/key");
  const current = (await worker.pushManager.getSubscription()) ?? (await worker.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(key) }));
  await post("/api/push/subscribe", current.toJSON());
  rememberPush(true);
}

export async function disablePush(): Promise<void> {
  rememberPush(false);
  const current = await subscription();
  if (!current) return;
  await post("/api/push/unsubscribe", { endpoint: current.endpoint });
  await current.unsubscribe();
}

export function pushTurnedOff(): boolean {
  return pushChoice() === "off";
}

export async function restorePush(): Promise<boolean> {
  if (pushSupport() !== "ready" || Notification.permission !== "granted" || pushTurnedOff()) return false;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      await enablePush();
      return true;
    } catch {
      await new Promise((resolve) => window.setTimeout(resolve, 300 * (attempt + 1)));
    }
  }
  return false;
}

let readyCheck: Promise<boolean> | null = null;

export async function pushReady(): Promise<boolean> {
  if (!readyCheck) {
    readyCheck = (async () => {
      if (await pushEnabled()) return true;
      return restorePush();
    })().finally(() => {
      readyCheck = null;
    });
  }
  return readyCheck;
}

const PUSH_ASKED = "mypocket-push-asked";

export function pushPromptAsked(): boolean {
  try {
    return localStorage.getItem(PUSH_ASKED) === "1";
  } catch {
    return false;
  }
}

export function rememberPushPrompt() {
  try {
    localStorage.setItem(PUSH_ASKED, "1");
  } catch {
    /* The next sign-in can ask again. */
  }
}

let offerPending = false;

export function offerPushAfterSignIn() {
  offerPending = true;
}

export function takePushOffer(): boolean {
  const pending = offerPending;
  offerPending = false;
  return pending;
}

export async function testPush(): Promise<void> {
  const current = await subscription();
  if (!current) throw new Error("Turn on notifications first.");
  await post("/api/push/test", { endpoint: current.endpoint });
}

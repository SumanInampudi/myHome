import { api } from "./api";

export const IDLE_MINUTES = 10;
const IDLE_MS = IDLE_MINUTES * 60 * 1000;
const PING_MS = 45 * 1000;
const ACTIVE_KEY = "mypocket-active-at";
const PING_KEY = "mypocket-ping-at";
const EVENTS = ["pointerdown", "pointermove", "keydown", "wheel", "touchstart", "scroll"] as const;

function read(key: string): number {
  try {
    return Number(localStorage.getItem(key)) || 0;
  } catch {
    return 0;
  }
}

function write(key: string, value: number) {
  try {
    localStorage.setItem(key, String(value));
  } catch {
    /* Each tab still tracks its own activity. */
  }
}

export function markSignedIn() {
  const now = Date.now();
  write(ACTIVE_KEY, now);
  write(PING_KEY, now);
}

export function wasIdle(): boolean {
  return Date.now() - read(ACTIVE_KEY) >= IDLE_MS - 60 * 1000;
}

/** Keeps the session alive while someone is using My Pocket, and calls `onIdle` after ten quiet minutes. */
export function watchIdle(onIdle: () => void): () => void {
  let active = read(ACTIVE_KEY) || Date.now();
  let pinged = read(PING_KEY);
  let done = false;
  const last = () => Math.max(active, read(ACTIVE_KEY));

  const check = () => {
    if (done) return true;
    if (Date.now() - last() < IDLE_MS) return false;
    done = true;
    onIdle();
    return true;
  };

  const ping = () => {
    const now = Date.now();
    pinged = Math.max(pinged, read(PING_KEY));
    if (now - pinged < PING_MS || last() <= pinged) return;
    pinged = now;
    write(PING_KEY, now);
    api("/api/auth/active", { method: "POST", body: "{}" }).catch(() => {
      pinged = 0;
      write(PING_KEY, 0);
    });
  };

  const touch = () => {
    if (check()) return;
    const now = Date.now();
    if (now - active < 1000) return;
    active = now;
    write(ACTIVE_KEY, now);
    ping();
  };

  let checked = Date.now();
  const tick = () => {
    if (check()) return;
    ping();
    // Notices a sign-out made from another device.
    if (document.visibilityState === "visible" && Date.now() - checked >= 30 * 1000 && Date.now() - pinged >= 30 * 1000) {
      checked = Date.now();
      api("/api/auth/check").catch(() => undefined);
    }
  };

  for (const name of EVENTS) window.addEventListener(name, touch, { capture: true, passive: true });
  document.addEventListener("visibilitychange", tick);
  window.addEventListener("focus", tick);
  const timer = window.setInterval(tick, 10 * 1000);
  tick();
  return () => {
    done = true;
    for (const name of EVENTS) window.removeEventListener(name, touch, { capture: true });
    document.removeEventListener("visibilitychange", tick);
    window.removeEventListener("focus", tick);
    window.clearInterval(timer);
  };
}

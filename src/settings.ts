import { useSyncExternalStore } from "react";
import { cleanSettings, DEFAULT_SETTINGS, type Settings } from "../worker/settingsSchema";
import { api, errorMessage } from "./api";
import { setAmountsHidden, setShowPaise } from "./format";

export * from "../worker/settingsSchema";

type SaveState = { status: "idle" | "saving" | "saved" | "error"; error: string };

let settings: Settings = DEFAULT_SETTINGS;
let owner: string | null = null;
let saveState: SaveState = { status: "idle", error: "" };
let saved: Settings = DEFAULT_SETTINGS;
let queue: Promise<void> = Promise.resolve();
let pending = 0;
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function emit() {
  listeners.forEach((listener) => listener());
}

const TEXT_SCALE: Record<Settings["textSize"], string> = { small: "0.92", normal: "1", large: "1.12", xlarge: "1.24" };

function apply(next: Settings) {
  settings = next;
  const root = document.documentElement;
  root.style.setProperty("--text-scale", TEXT_SCALE[next.textSize]);
  root.style.setProperty("--text-scale-root", TEXT_SCALE[next.textSize]);
  root.dataset.text = next.textSize;
  if (next.animations) delete root.dataset.motion;
  else root.dataset.motion = "off";
  setShowPaise(next.showPaise);
  emit();
}

export function getSettings(): Settings {
  return settings;
}

export function hasSettingsOwner(): boolean {
  return owner !== null;
}

/** Loads the signed-in person's settings before any page renders. */
export function loadSettings(userId: string | null, raw?: unknown) {
  owner = userId;
  saved = cleanSettings(raw ?? {});
  saveState = { status: "idle", error: "" };
  apply(saved);
  if (userId && saved.hideOnOpen) setAmountsHidden(true);
}

export function updateSettings(patch: Partial<Settings>) {
  if (!owner) return;
  const userId = owner;
  const next = cleanSettings({ ...settings, ...patch });
  saveState = { status: "saving", error: "" };
  apply(next);
  pending += 1;
  queue = queue.then(async () => {
    pending -= 1;
    if (owner !== userId || pending > 0) return;
    const body = settings;
    try {
      const result = await api<{ settings: Settings }>("/api/profile/settings", { method: "PUT", body: JSON.stringify(body) });
      if (owner !== userId) return;
      saved = cleanSettings(result.settings);
      if (pending === 0) {
        saveState = { status: "saved", error: "" };
        emit();
      }
    } catch (err) {
      if (owner !== userId || pending > 0) return;
      saveState = { status: "error", error: errorMessage(err, "Could not save that setting.") };
      apply(saved);
    }
  });
}

export function useSettings(): Settings {
  return useSyncExternalStore(subscribe, getSettings);
}

export function useSaveState(): SaveState {
  return useSyncExternalStore(subscribe, () => saveState);
}

/** True when the person turned animations off or their device asks for less motion. */
export function motionOff(): boolean {
  return !settings.animations || (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false);
}

/** The page My Pocket opens on. */
export function entryPath(): string {
  return settings.startPage;
}

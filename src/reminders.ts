import { useEffect, useSyncExternalStore } from "react";
import { useLocation } from "react-router-dom";
import type { Alert, AlertKind } from "../worker/reminderAlerts";
import type { Repeat } from "../worker/reminderDates";
import { api, errorMessage } from "./api";
import type { IconName } from "./components/ui/Icon";
import { useSettings } from "./settings";

export { dueText } from "../worker/reminderAlerts";

export type Reminder = {
  id: string;
  title: string;
  note: string;
  dueOn: string;
  daysLeft: number;
  repeat: Repeat;
  assigneeId: string | null;
  assigneeName: string | null;
  snoozedUntil: string | null;
  doneAt: string | null;
  doneById: string | null;
  doneByName: string | null;
  createdById: string;
  createdByName: string;
  mine: boolean;
  active: boolean;
};

export type ReminderAlert = Omit<Alert, "seenKeys"> & { unread: boolean };

export type ReminderData = {
  today: string;
  lead: number;
  count: number;
  unread: number;
  alerts: ReminderAlert[];
  reminders: Reminder[];
  done: Reminder[];
  documents: { id: string; title: string; expiresOn: string; daysLeft: number }[];
};

export const ALERT_ICONS: Record<AlertKind, IconName> = {
  reminder: "bell",
  bill: "calendar",
  document: "document",
  review: "flag",
  unlocked: "unlock",
  card: "card",
};

type State = { userId: string | null; data: ReminderData | null; error: string };

let state: State = { userId: null, data: null, error: "" };
let lastKey = "";
let ticket = 0;
const listeners = new Set<() => void>();

function publish(next: State) {
  state = next;
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

let current: { userId: string; lead: number; docs: number; cards: number; hide: string } | null = null;
let timer = 0;

export async function refreshReminders(): Promise<void> {
  window.clearTimeout(timer);
  if (!current) return;
  const { userId, lead, docs, cards, hide } = current;
  const mine = ++ticket;
  try {
    const data = await api<ReminderData>(`/api/reminders?lead=${lead}&docs=${docs}&cards=${cards}${hide ? `&hide=${hide}` : ""}`);
    if (mine === ticket) publish({ userId, data, error: "" });
  } catch (err) {
    if (mine === ticket) publish({ userId, data: state.userId === userId ? state.data : null, error: errorMessage(err, "Could not load reminders.") });
  }
}

export async function markRemindersSeen(): Promise<void> {
  const data = state.data;
  if (!current || !data || state.userId !== current.userId || data.unread === 0) return;
  const { lead, docs } = current;
  ticket += 1;
  publish({ ...state, data: { ...data, unread: 0, alerts: data.alerts.map((alert) => ({ ...alert, unread: false })) } });
  try {
    await api("/api/reminders/seen", { method: "POST", body: JSON.stringify({ lead, docs, keys: data.alerts.map((alert) => alert.key) }) });
  } catch {
    void refreshReminders();
  }
}

if (typeof window !== "undefined") {
  window.addEventListener("mypocket:data-changed", () => {
    window.clearTimeout(timer);
    timer = window.setTimeout(() => void refreshReminders(), 300);
  });
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") void refreshReminders();
  });
}

export function useReminders(): { data: ReminderData | null; error: string } {
  const { pathname } = useLocation();
  const { reminderLeadDays, reminderDays, cardReminderDays, hiddenAlerts } = useSettings();
  const hide = hiddenAlerts.join(",");
  const snapshot = useSyncExternalStore(subscribe, () => state);
  const signedIn = Boolean(current?.userId) || Boolean(snapshot.userId);

  useEffect(() => {
    const userId = snapshot.userId ?? "session";
    const key = `${userId}|${reminderLeadDays}|${reminderDays}|${cardReminderDays}|${hide}|${pathname}`;
    current = { userId, lead: reminderLeadDays, docs: reminderDays, cards: cardReminderDays, hide };
    if (key === lastKey) return;
    lastKey = key;
    void refreshReminders();
  }, [pathname, reminderLeadDays, reminderDays, cardReminderDays, hide, snapshot.userId]);

  return signedIn ? snapshot : { data: null, error: "" };
}

export function startReminders(userId: string | null) {
  if (!userId) {
    current = null;
    lastKey = "";
    ticket += 1;
    if (state.userId) publish({ userId: null, data: null, error: "" });
    return;
  }
  if (state.userId !== userId) publish({ userId, data: null, error: "" });
  void refreshReminders();
}

export function automaticAlerts(data: ReminderData): ReminderAlert[] {
  return data.alerts.filter((alert) => alert.kind !== "reminder");
}

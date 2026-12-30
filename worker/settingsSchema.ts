export const START_PAGES = [
  { to: "/books", label: "Overview" },
  { to: "/books/expenses", label: "Expenses" },
  { to: "/books/revenue", label: "Income" },
  { to: "/books/reports", label: "Reports" },
  { to: "/books/cash", label: "Cash & bank" },
  { to: "/books/investments", label: "Investments" },
  { to: "/books/receivables", label: "Owed to me" },
  { to: "/books/payables", label: "I owe" },
  { to: "/books/bills", label: "Bills" },
  { to: "/books/documents", label: "Documents" },
  { to: "/books/receipts", label: "Receipts" },
  { to: "/books/assets", label: "Assets" },
  { to: "/books/review", label: "Review" },
  { to: "/books/search", label: "Search" },
] as const;

export const TAB_COUNT = 4;
export const DEFAULT_TABS = ["/books", "/books/expenses", "/books/revenue", "/books/reports"];
export const DEFAULT_QUICK_AMOUNTS = [1000, 2000, 5000, 10000];
export const MAX_FAVORITES = 6;
export const TEXT_SIZES = ["small", "normal", "large", "xlarge"] as const;
export const REPORT_PERIODS = ["week", "month", "year", "all"] as const;
export const REMINDER_DAYS = [7, 14, 30, 60, 90] as const;
export const CARD_REMINDER_DAYS = [3, 5, 7, 10, 14] as const;
export const REMINDER_LEAD_DAYS = [1, 3, 7, 14, 30] as const;
export const SUMMARY_EVERY = ["daily", "weekly", "off"] as const;
export const SUMMARY_HOURS = [6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21] as const;
export const WEEKDAYS = [0, 1, 2, 3, 4, 5, 6] as const;
export const OPTIONAL_ALERTS = ["bill", "document", "review", "unlocked", "card"] as const;
export type OptionalAlert = (typeof OPTIONAL_ALERTS)[number];

export type Settings = {
  paymentMethodId: string;
  favoriteTypes: string[];
  accountId: string;
  quickAmounts: number[];
  linesOpen: boolean;
  palette: string;
  textSize: (typeof TEXT_SIZES)[number];
  animations: boolean;
  showPaise: boolean;
  hideOnOpen: boolean;
  startPage: string;
  tabs: string[];
  reportPeriod: (typeof REPORT_PERIODS)[number];
  reminderDays: number;
  cardReminderDays: number;
  reminderLeadDays: number;
  hiddenAlerts: OptionalAlert[];
  summaryEvery: (typeof SUMMARY_EVERY)[number];
  summaryHour: number;
  summaryWeekday: number;
  notifyReview: boolean;
  notifyReminder: boolean;
  notifyTransactions: boolean;
  notifyEdits: boolean;
  notifySignIns: boolean;
};

export const DEFAULT_SETTINGS: Settings = {
  paymentMethodId: "",
  favoriteTypes: [],
  accountId: "",
  quickAmounts: DEFAULT_QUICK_AMOUNTS,
  linesOpen: false,
  palette: "",
  textSize: "normal",
  animations: true,
  showPaise: true,
  hideOnOpen: false,
  startPage: "/books",
  tabs: DEFAULT_TABS,
  reportPeriod: "week",
  reminderDays: 30,
  cardReminderDays: 7,
  reminderLeadDays: 7,
  hiddenAlerts: [],
  summaryEvery: "daily",
  summaryHour: 9,
  summaryWeekday: 1,
  notifyReview: true,
  notifyReminder: true,
  notifyTransactions: true,
  notifyEdits: true,
  notifySignIns: false,
};

const PAGES = new Set<string>(START_PAGES.map((page) => page.to));

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}

function oneOf<T extends string | number>(list: readonly T[], value: unknown, fallback: T): T {
  return list.includes(value as T) ? (value as T) : fallback;
}

function flag(value: unknown, fallback: boolean): boolean {
  return typeof value === "boolean" ? value : fallback;
}

function id(value: unknown): string {
  return typeof value === "string" ? value.trim().slice(0, 120) : "";
}

function ids(value: unknown, max: number): string[] {
  return Array.isArray(value) ? [...new Set(value.map(id).filter(Boolean))].slice(0, max) : [];
}

/** Keeps only known settings with valid values; anything else falls back to the default. */
export function cleanSettings(raw: unknown): Settings {
  const input = record(raw);
  const d = DEFAULT_SETTINGS;
  const quick = Array.isArray(input.quickAmounts)
    ? [...new Set(input.quickAmounts.map(Number).filter((n) => Number.isInteger(n) && n > 0 && n <= 10_000_000))].slice(0, 4)
    : [];
  const tabs = ids(input.tabs, 20).filter((to) => PAGES.has(to));
  return {
    paymentMethodId: id(input.paymentMethodId),
    favoriteTypes: ids(input.favoriteTypes, MAX_FAVORITES),
    accountId: id(input.accountId),
    quickAmounts: quick.length ? quick : d.quickAmounts,
    linesOpen: flag(input.linesOpen, d.linesOpen),
    palette: /^[a-z]{1,20}$/.test(id(input.palette)) ? id(input.palette) : "",
    textSize: oneOf(TEXT_SIZES, input.textSize, d.textSize),
    animations: flag(input.animations, d.animations),
    showPaise: flag(input.showPaise, d.showPaise),
    hideOnOpen: flag(input.hideOnOpen, d.hideOnOpen),
    startPage: PAGES.has(id(input.startPage)) ? id(input.startPage) : d.startPage,
    tabs: tabs.length === TAB_COUNT ? tabs : d.tabs,
    reportPeriod: oneOf(REPORT_PERIODS, input.reportPeriod, d.reportPeriod),
    reminderDays: oneOf<number>(REMINDER_DAYS, input.reminderDays, d.reminderDays),
    cardReminderDays: oneOf<number>(CARD_REMINDER_DAYS, input.cardReminderDays, d.cardReminderDays),
    reminderLeadDays: oneOf<number>(REMINDER_LEAD_DAYS, input.reminderLeadDays, d.reminderLeadDays),
    hiddenAlerts: Array.isArray(input.hiddenAlerts) ? [...new Set(input.hiddenAlerts.filter((kind): kind is OptionalAlert => OPTIONAL_ALERTS.includes(kind as OptionalAlert)))] : d.hiddenAlerts,
    summaryEvery: oneOf(SUMMARY_EVERY, input.summaryEvery, d.summaryEvery),
    summaryHour: oneOf<number>(SUMMARY_HOURS, Number(input.summaryHour), d.summaryHour),
    summaryWeekday: oneOf<number>(WEEKDAYS, Number(input.summaryWeekday), d.summaryWeekday),
    notifyReview: flag(input.notifyReview, d.notifyReview),
    notifyReminder: flag(input.notifyReminder, d.notifyReminder),
    notifyTransactions: flag(input.notifyTransactions, d.notifyTransactions),
    notifyEdits: flag(input.notifyEdits, d.notifyEdits),
    notifySignIns: flag(input.notifySignIns, d.notifySignIns),
  };
}

export function optionalAlerts(values: string[]): OptionalAlert[] {
  return [...new Set(values.filter((kind): kind is OptionalAlert => OPTIONAL_ALERTS.includes(kind as OptionalAlert)))];
}

/** Whether this person's reminder summary is due at the given moment, in India time. */
export function summaryDue(settings: Pick<Settings, "summaryEvery" | "summaryHour" | "summaryWeekday">, at: number): boolean {
  if (settings.summaryEvery === "off") return false;
  const ist = new Date(at + 330 * 60_000);
  if (ist.getUTCHours() !== settings.summaryHour) return false;
  return settings.summaryEvery === "daily" || ist.getUTCDay() === settings.summaryWeekday;
}

export function parseSettings(stored: string | null | undefined): Settings {
  try {
    return cleanSettings(stored ? JSON.parse(stored) : {});
  } catch {
    return cleanSettings({});
  }
}

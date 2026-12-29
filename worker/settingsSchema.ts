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
  };
}

export function parseSettings(stored: string | null | undefined): Settings {
  try {
    return cleanSettings(stored ? JSON.parse(stored) : {});
  } catch {
    return cleanSettings({});
  }
}

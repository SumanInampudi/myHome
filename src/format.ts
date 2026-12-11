const IST = "Asia/Kolkata";

const inr = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/** Stored amounts are paise. One rupee is 100 paise. */
export function money(paise: number): string {
  return inr.format(paise / 100);
}

export function paiseToInput(paise: number): string {
  return (paise / 100).toFixed(2);
}

export function istParts(date = new Date()): { year: string; month: string; day: string } {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: IST,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const read = (type: string) => parts.find((part) => part.type === type)?.value ?? "";
  return { year: read("year"), month: read("month"), day: read("day") };
}

export function todayISO(): string {
  const { year, month, day } = istParts();
  return `${year}-${month}-${day}`;
}

/** Monday of the current IST week, as YYYY-MM-DD. */
export function weekStartISO(date = new Date()): string {
  const today = todayISO();
  const weekday = new Intl.DateTimeFormat("en-US", { timeZone: IST, weekday: "short" }).format(date);
  const offset = { Mon: 0, Tue: 1, Wed: 2, Thu: 3, Fri: 4, Sat: 5, Sun: 6 }[weekday] ?? 0;
  const [year, month, day] = today.split("-").map(Number);
  const start = new Date(Date.UTC(year, month - 1, day - offset));
  return `${start.getUTCFullYear()}-${String(start.getUTCMonth() + 1).padStart(2, "0")}-${String(start.getUTCDate()).padStart(2, "0")}`;
}

export function monthStartISO(): string {
  const { year, month } = istParts();
  return `${year}-${month}-01`;
}

export function yearStartISO(): string {
  const { year } = istParts();
  return `${year}-01-01`;
}

/** Calendar days are shown as dd/mm/yyyy. Storage stays yyyy-mm-dd. */
export function formatDate(iso: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!match) return iso;
  return `${match[3]}/${match[2]}/${match[1]}`;
}

export function parseIndianDate(value: string): string | null {
  const trimmed = value.trim();
  const slashed = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(trimmed);
  const compact = /^(\d{2})(\d{2})(\d{4})$/.exec(trimmed.replace(/\D/g, ""));
  const match = slashed ?? (trimmed.length === 8 ? compact : null);
  if (!match) return null;
  const day = Number(match[1]);
  const month = Number(match[2]);
  const year = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || year < 1900 || year > 2100) return null;
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null;
  return `${match[3]}-${match[2]}-${match[1]}`;
}

export function formatDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: IST,
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  }).formatToParts(date);
  const read = (type: string) => parts.find((part) => part.type === type)?.value ?? "";
  return `${read("day")}/${read("month")}/${read("year")}, ${read("hour")}:${read("minute")} ${read("dayPeriod").toLowerCase()}`;
}

export function formatMonth(isoMonth: string): string {
  const match = /^(\d{4})-(\d{2})$/.exec(isoMonth);
  if (!match) return isoMonth;
  return `${match[2]}/${match[1]}`;
}

export function addMonths(isoMonth: string, delta: number): string {
  const year = Number(isoMonth.slice(0, 4));
  const month = Number(isoMonth.slice(5, 7));
  const shifted = new Date(Date.UTC(year, month - 1 + delta, 1));
  return `${shifted.getUTCFullYear()}-${String(shifted.getUTCMonth() + 1).padStart(2, "0")}`;
}

/** True when the query is empty, or it matches the note/type text or the rupee digits. */
export function matchesLedgerSearch(query: string, text: string, amountCents: number): boolean {
  const trimmed = query.trim().toLowerCase();
  if (!trimmed) return true;
  if (text.toLowerCase().includes(trimmed)) return true;
  const digits = trimmed.replace(/\D/g, "");
  if (!digits) return false;
  return (amountCents / 100).toFixed(2).replace(/\D/g, "").includes(digits);
}

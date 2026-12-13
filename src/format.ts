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

/** Strip currency noise; keep digits and at most one decimal (2 places). */
export function sanitizeMoneyInput(raw: string): string {
  let text = raw.replace(/[₹,\s]/g, "").replace(/[^\d.]/g, "");
  const dot = text.indexOf(".");
  if (dot !== -1) {
    text = `${text.slice(0, dot + 1)}${text.slice(dot + 1).replace(/\./g, "")}`;
    const [whole, fraction = ""] = text.split(".");
    text = `${whole.slice(0, 10)}.${fraction.slice(0, 2)}`;
  } else {
    text = text.slice(0, 10);
  }
  if (text === ".") return "0.";
  return text;
}

/** Group an integer string with Indian commas: 12,34,567. */
export function groupIndianDigits(digits: string): string {
  const cleaned = digits.replace(/\D/g, "");
  if (!cleaned) return "";
  if (cleaned.length <= 3) return cleaned;
  const last3 = cleaned.slice(-3);
  let rest = cleaned.slice(0, -3);
  const chunks: string[] = [];
  while (rest.length > 2) {
    chunks.unshift(rest.slice(-2));
    rest = rest.slice(0, -2);
  }
  if (rest) chunks.unshift(rest);
  return `${chunks.join(",")},${last3}`;
}

/** Display form of a clean amount string (e.g. 100000.5 → 1,00,000.5). */
export function formatIndianMoneyInput(clean: string): string {
  if (!clean) return "";
  const endsWithDot = clean.endsWith(".");
  const [rawWhole, fraction] = clean.split(".");
  const whole = rawWhole.replace(/^0+(?=\d)/, "") || (fraction !== undefined ? "0" : "");
  if (!whole && fraction === undefined) return "";
  const grouped = groupIndianDigits(whole || "0");
  if (fraction !== undefined) return endsWithDot && fraction === "" ? `${grouped}.` : `${grouped}.${fraction}`;
  return grouped;
}

const ONES = ["", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine"];
const TEENS = ["Ten", "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen"];
const TENS = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];

function underHundred(n: number): string {
  if (n < 10) return ONES[n];
  if (n < 20) return TEENS[n - 10];
  const ten = Math.floor(n / 10);
  const one = n % 10;
  return one ? `${TENS[ten]} ${ONES[one]}` : TENS[ten];
}

function underThousand(n: number): string {
  if (n < 100) return underHundred(n);
  const hundred = Math.floor(n / 100);
  const rest = n % 100;
  return rest ? `${ONES[hundred]} Hundred ${underHundred(rest)}` : `${ONES[hundred]} Hundred`;
}

/** Indian scale words for a non-negative integer (crore / lakh / thousand). */
export function indianNumberWords(value: number): string {
  if (!Number.isFinite(value) || value < 0) return "";
  const n = Math.floor(value);
  if (n === 0) return "Zero";
  if (n > 999_99_99_999) return "";

  const crore = Math.floor(n / 1_00_00_000);
  const lakh = Math.floor((n % 1_00_00_000) / 1_00_000);
  const thousand = Math.floor((n % 1_00_000) / 1_000);
  const rest = n % 1_000;
  const parts: string[] = [];
  if (crore) parts.push(`${underThousand(crore)} Crore`);
  if (lakh) parts.push(`${underHundred(lakh)} Lakh`);
  if (thousand) parts.push(`${underHundred(thousand)} Thousand`);
  if (rest) parts.push(underThousand(rest));
  return parts.join(" ");
}

/** "One Thousand Rupees" / "One Thousand Rupees and Fifty Paise" from a clean input string. */
export function rupeesInWordsFromInput(clean: string): string {
  const text = sanitizeMoneyInput(clean);
  if (!text || text === "0" || text === "0." || text === "0.0" || text === "0.00") return "";
  const [wholeText, fraction = ""] = text.split(".");
  const rupees = Number(wholeText || "0");
  const paise = fraction === "" ? 0 : Number(fraction.padEnd(2, "0").slice(0, 2));
  if (!Number.isFinite(rupees) || rupees < 0) return "";
  if (rupees === 0 && paise === 0) return "";

  const rupeeWords =
    rupees === 0 ? "Zero Rupees" : `${indianNumberWords(rupees)} ${rupees === 1 ? "Rupee" : "Rupees"}`;
  if (!paise) return rupeeWords;
  return `${rupeeWords} and ${indianNumberWords(paise)} ${paise === 1 ? "Paisa" : "Paise"}`;
}

/** Count digits + decimal point before caret so reformatting can restore it. */
export function moneyCaretIndex(text: string, caret: number | null): number {
  const end = caret == null ? text.length : Math.max(0, Math.min(caret, text.length));
  let count = 0;
  for (let i = 0; i < end; i++) {
    if (/\d/.test(text[i]) || text[i] === ".") count += 1;
  }
  return count;
}

export function caretFromMoneyIndex(formatted: string, index: number): number {
  if (index <= 0) return 0;
  let count = 0;
  for (let i = 0; i < formatted.length; i++) {
    if (/\d/.test(formatted[i]) || formatted[i] === ".") {
      count += 1;
      if (count >= index) return i + 1;
    }
  }
  return formatted.length;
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

/** Shift a YYYY-MM-DD calendar day by whole days (UTC-safe for date-only strings). */
export function shiftISODate(iso: string, deltaDays: number): string {
  const [year, month, day] = iso.split("-").map(Number);
  const next = new Date(Date.UTC(year, month - 1, day + deltaDays));
  return `${next.getUTCFullYear()}-${String(next.getUTCMonth() + 1).padStart(2, "0")}-${String(next.getUTCDate()).padStart(2, "0")}`;
}

/** Monday of the week that contains a YYYY-MM-DD calendar day. */
export function weekStartOfISO(iso: string): string {
  const [year, month, day] = iso.split("-").map(Number);
  const weekday = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
  const offset = weekday === 0 ? 6 : weekday - 1;
  return shiftISODate(iso, -offset);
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

const IST = "Asia/Kolkata";

const inr = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const inrWhole = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
});

const HIDDEN_KEY = "mypocket-hide-amounts";
const HIDDEN = "₹••••";
const HIDDEN_SHORT = "₹••";
const AMOUNT_IN_TEXT = /[-−]?₹\s?\d[\d,]*(?:\.\d+)?/g;

function readHidden(): boolean {
  try {
    return localStorage.getItem(HIDDEN_KEY) === "1";
  } catch {
    return false;
  }
}

let amountsHidden = readHidden();
let revealing = false;
const hiddenListeners = new Set<() => void>();

export function areAmountsHidden(): boolean {
  return amountsHidden;
}

export function setAmountsHidden(next: boolean): void {
  amountsHidden = next;
  try {
    localStorage.setItem(HIDDEN_KEY, next ? "1" : "0");
  } catch {
    /* private mode */
  }
  hiddenListeners.forEach((listener) => listener());
}

export function onAmountsHidden(listener: () => void): () => void {
  hiddenListeners.add(listener);
  return () => hiddenListeners.delete(listener);
}

/** Runs a synchronous render with real amounts, for exports. */
export function withAmountsShown<T>(run: () => T): T {
  revealing = true;
  try {
    return run();
  } finally {
    revealing = false;
  }
}

let showPaise = true;

export function showsPaise(): boolean {
  return showPaise;
}

export function setShowPaise(next: boolean): void {
  if (next === showPaise) return;
  showPaise = next;
  hiddenListeners.forEach((listener) => listener());
}

const masking = () => amountsHidden && !revealing;

function rupees(paise: number): string {
  return showPaise || revealing ? inr.format(paise / 100) : inrWhole.format(Math.round(paise / 100));
}

/** Hides rupee amounts written inside a sentence, such as a log entry. */
export function maskAmounts(text: string): string {
  return masking() ? text.replace(AMOUNT_IN_TEXT, HIDDEN) : text;
}

/** Always the real amount; pair with maskAmounts when showing it. */
export function moneyPlain(paise: number): string {
  return rupees(paise);
}

/** Stored amounts are paise. One rupee is 100 paise. */
export function money(paise: number): string {
  return masking() ? HIDDEN : rupees(paise);
}

/** Calendar cells: whole rupees, no paise. */
export function moneyWhole(paise: number): string {
  return masking() ? HIDDEN : inrWhole.format(Math.round(paise / 100));
}

function shortRupees(rupees: number): string {
  if (rupees < 1000) return String(rupees);
  if (rupees < 100_000) return `${Math.round(rupees / 1000)}K`;
  if (rupees < 10_000_000) return `${Math.round(rupees / 100_000)}L`;
  return `${Math.round(rupees / 10_000_000)}Cr`;
}

/** Compact calendar amounts on phone: ₹12K · ₹1L · ₹3Cr (whole units only). */
export function moneyShort(paise: number): string {
  if (masking()) return HIDDEN_SHORT;
  const sign = paise < 0 ? "−" : "";
  return `${sign}₹${shortRupees(Math.abs(Math.round(paise / 100)))}`;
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

/** Compact calendar days as dd/mm/yyyy (inputs). Storage stays yyyy-mm-dd. */
export function formatDate(iso: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!match) return iso;
  return `${match[3]}/${match[2]}/${match[1]}`;
}

const SHORT_MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const LONG_MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];
const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

function dayOrdinal(day: number): string {
  const teen = day % 100;
  if (teen >= 11 && teen <= 13) return `${day}th`;
  switch (day % 10) {
    case 1:
      return `${day}st`;
    case 2:
      return `${day}nd`;
    case 3:
      return `${day}rd`;
    default:
      return `${day}th`;
  }
}

/** Compact display dates: 14 Dec 2026. */
export function formatDateShort(iso: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!match) return iso;
  const month = Number(match[2]);
  const day = Number(match[3]);
  return `${day} ${SHORT_MONTHS[month - 1]} ${match[1]}`;
}

/** Display dates: December 14th 2026, Monday. */
export function formatDateLong(iso: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!match) return iso;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return iso;
  return `${LONG_MONTHS[month - 1]} ${dayOrdinal(day)} ${year}, ${WEEKDAYS[date.getUTCDay()]}`;
}

/** Display months: December 2026. */
export function formatMonthLong(isoMonth: string): string {
  const match = /^(\d{4})-(\d{2})$/.exec(isoMonth);
  if (!match) return isoMonth;
  const month = Number(match[2]);
  if (month < 1 || month > 12) return isoMonth;
  return `${LONG_MONTHS[month - 1]} ${match[1]}`;
}

/** Compact range for report period captions, e.g. 6–13 Dec or 28 Nov – 4 Dec 2025. */
export function formatPeriodRange(from?: string, to?: string): string {
  if (!from && !to) return "All time";
  if (from && !to) return `From ${formatDate(from)}`;
  if (!from && to) return `Until ${formatDate(to)}`;
  if (from === to) return formatDate(from!);

  const a = /^(\d{4})-(\d{2})-(\d{2})$/.exec(from!);
  const b = /^(\d{4})-(\d{2})-(\d{2})$/.exec(to!);
  if (!a || !b) return `${formatDate(from!)} – ${formatDate(to!)}`;

  const dayA = String(Number(a[3]));
  const dayB = String(Number(b[3]));
  const monthA = SHORT_MONTHS[Number(a[2]) - 1];
  const monthB = SHORT_MONTHS[Number(b[2]) - 1];
  const yearA = a[1];
  const yearB = b[1];

  if (yearA === yearB && a[2] === b[2]) return `${dayA}–${dayB} ${monthA}`;
  if (yearA === yearB) return `${dayA} ${monthA} – ${dayB} ${monthB}`;
  return `${dayA} ${monthA} ${yearA} – ${dayB} ${monthB} ${yearB}`;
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
    day: "numeric",
    month: "long",
    year: "numeric",
    weekday: "long",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  }).formatToParts(date);
  const read = (type: string) => parts.find((part) => part.type === type)?.value ?? "";
  const day = Number(read("day"));
  if (!day) return iso;
  return `${read("month")} ${dayOrdinal(day)} ${read("year")}, ${read("weekday")}, ${read("hour")}:${read("minute")} ${read("dayPeriod").toLowerCase()}`;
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

type ExpenseSearchFields = {
  note: string;
  categoryName: string;
  paymentMethodName: string;
  enteredByName: string;
  spentOn: string;
  amountCents: number;
  receiptName?: string | null;
  receipts?: { name: string }[];
  needsReview?: boolean;
  locked?: boolean;
  id?: string;
};

/** Match a free-text query against expense fields (note, type, pay, person, date, amount, receipt, flags). */
export function matchesExpenseSearch(query: string, entry: ExpenseSearchFields): boolean {
  const trimmed = query.trim().toLowerCase();
  if (!trimmed) return true;
  const amountText = `${(entry.amountCents / 100).toFixed(2)} ${Math.round(entry.amountCents / 100)}`;
  const dateDigits = entry.spentOn.replace(/\D/g, "");
  const displayDate = formatDate(entry.spentOn);
  const longDate = formatDateLong(entry.spentOn);
  const haystack = [
    entry.note,
    entry.categoryName,
    entry.paymentMethodName,
    entry.enteredByName,
    entry.spentOn,
    displayDate,
    longDate,
    amountText,
    entry.receiptName ?? "",
    ...(entry.receipts ?? []).map((receipt) => receipt.name),
    entry.needsReview ? "review needs review" : "",
    entry.locked ? "locked" : "",
    entry.id ?? "",
  ]
    .join(" ")
    .toLowerCase();
  if (haystack.includes(trimmed)) return true;
  const digits = trimmed.replace(/\D/g, "");
  if (!digits) return false;
  if (amountText.replace(/\D/g, "").includes(digits)) return true;
  if (dateDigits.includes(digits)) return true;
  return false;
}

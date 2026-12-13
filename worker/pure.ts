export const TAX_TAGS = {
  cash: "Cash",
  upi: "UPI",
  bank: "Bank Transfer",
} as const;

export type TaxTag = keyof typeof TAX_TAGS;

/** Accepts the current payment tags and the old GST tags while data is remapped. */
export function taxTagOf(value: unknown): TaxTag | null {
  if (value == null || value === "") return null;
  if (typeof value !== "string") return null;
  if (value in TAX_TAGS) return value as TaxTag;
  if (value === "gst") return "bank";
  if (value === "non_gst") return "upi";
  return null;
}

export function taxLabel(tag: string | null | undefined): string {
  if (!tag) return "";
  const mapped = taxTagOf(tag);
  if (mapped) return TAX_TAGS[mapped];
  return "";
}

export function cleanVendor(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const name = value.trim().replace(/\s+/g, " ");
  if (!name) return null;
  return name.slice(0, 80);
}

export type Transfer = { from: string; to: string; amountCents: number };

export type SettleLine = {
  name: string;
  investedCents: number;
  receivedCents: number;
  fairCents: number;
  gapCents: number;
};

/**
 * Even out what partners have received so far in proportion to what they invested.
 * `received` is each partner's net receipts (payouts from the station plus transfers in, minus transfers out).
 */
export function settleUp(
  partners: { name: string; investedCents: number }[],
  received: Record<string, number>,
): { lines: SettleLine[]; transfers: Transfer[]; paidOutCents: number } {
  const names = new Set(partners.map((row) => row.name));
  for (const name of Object.keys(received)) names.add(name);
  const invested = new Map(partners.map((row) => [row.name, Math.max(0, row.investedCents)]));
  const list = [...names].sort((a, b) => (invested.get(b) ?? 0) - (invested.get(a) ?? 0) || a.localeCompare(b));
  const totalInvested = list.reduce((sum, name) => sum + (invested.get(name) ?? 0), 0);
  const paidOutCents = list.reduce((sum, name) => sum + (received[name] ?? 0), 0);

  const fair = new Map<string, number>();
  let assigned = 0;
  for (const name of list) {
    const share = totalInvested > 0 ? Math.round((paidOutCents * (invested.get(name) ?? 0)) / totalInvested) : 0;
    fair.set(name, share);
    assigned += share;
  }
  const leftover = paidOutCents - assigned;
  if (leftover !== 0 && list.length > 0 && totalInvested > 0) {
    const top = list[0];
    fair.set(top, (fair.get(top) ?? 0) + leftover);
  }

  const lines = list.map((name) => {
    const receivedCents = received[name] ?? 0;
    const fairCents = fair.get(name) ?? 0;
    return { name, investedCents: invested.get(name) ?? 0, receivedCents, fairCents, gapCents: fairCents - receivedCents };
  });

  const owes = lines.filter((line) => line.gapCents < 0).map((line) => ({ name: line.name, left: -line.gapCents }));
  const owed = lines.filter((line) => line.gapCents > 0).map((line) => ({ name: line.name, left: line.gapCents }));
  owes.sort((a, b) => b.left - a.left || a.name.localeCompare(b.name));
  owed.sort((a, b) => b.left - a.left || a.name.localeCompare(b.name));
  const transfers: Transfer[] = [];
  let i = 0;
  let j = 0;
  while (i < owes.length && j < owed.length) {
    const amount = Math.min(owes[i].left, owed[j].left);
    if (amount > 0) transfers.push({ from: owes[i].name, to: owed[j].name, amountCents: amount });
    owes[i].left -= amount;
    owed[j].left -= amount;
    if (owes[i].left === 0) i += 1;
    if (owed[j].left === 0) j += 1;
  }
  return { lines, transfers, paidOutCents };
}

export function monthsElapsed(fromIso: string, toIso: string): number {
  const fy = Number(fromIso.slice(0, 4));
  const fm = Number(fromIso.slice(5, 7));
  const fd = Number(fromIso.slice(8, 10));
  const ty = Number(toIso.slice(0, 4));
  const tm = Number(toIso.slice(5, 7));
  const td = Number(toIso.slice(8, 10));
  let months = (ty - fy) * 12 + (tm - fm);
  if (td < fd) months -= 1;
  return Math.max(0, months);
}

/** Straight-line book value on a day. No life means the asset is carried at cost. */
export function bookValue(costCents: number, purchasedOn: string, lifeMonths: number | null, onIso: string): number {
  if (onIso < purchasedOn) return 0;
  if (!lifeMonths || lifeMonths <= 0) return costCents;
  const used = Math.min(lifeMonths, monthsElapsed(purchasedOn, onIso));
  return Math.max(0, costCents - Math.round((costCents * used) / lifeMonths));
}

export function lastDayOfMonth(month: string): number {
  const year = Number(month.slice(0, 4));
  const mon = Number(month.slice(5, 7));
  return new Date(Date.UTC(year, mon, 0)).getUTCDate();
}

export function dueDate(month: string, dueDay: number): string {
  const day = Math.min(Math.max(1, dueDay), lastDayOfMonth(month));
  return `${month}-${String(day).padStart(2, "0")}`;
}

export function addDays(iso: string, delta: number): string {
  const [year, month, day] = iso.split("-").map(Number);
  const next = new Date(Date.UTC(year, month - 1, day + delta));
  return `${next.getUTCFullYear()}-${String(next.getUTCMonth() + 1).padStart(2, "0")}-${String(next.getUTCDate()).padStart(2, "0")}`;
}

/** Monday on or before the day. */
export function mondayOf(iso: string): string {
  const [year, month, day] = iso.split("-").map(Number);
  const weekday = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
  return addDays(iso, -((weekday + 6) % 7));
}

export type BillStatus = "paid" | "overdue" | "due-week" | "upcoming";

export function billStatus(dueOn: string, paid: boolean, today: string): BillStatus {
  if (paid) return "paid";
  if (dueOn < today) return "overdue";
  const weekEnd = addDays(mondayOf(today), 6);
  if (dueOn <= weekEnd) return "due-week";
  return "upcoming";
}

export function weekdayIndex(iso: string): number {
  const [year, month, day] = iso.split("-").map(Number);
  return (new Date(Date.UTC(year, month - 1, day)).getUTCDay() + 6) % 7;
}

export function rupeesPlain(cents: number): string {
  const sign = cents < 0 ? "-" : "";
  const abs = Math.abs(cents);
  return `${sign}${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, "0")}`;
}

export function slashDate(iso: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  return match ? `${match[3]}/${match[2]}/${match[1]}` : iso;
}

export function csvCell(value: string | number | null | undefined): string {
  const text = value == null ? "" : String(value);
  const guarded = /^[=+\-@\t\r]/.test(text) && !/^-?\d+(\.\d+)?$/.test(text) ? `'${text}` : text;
  return /[",\r\n]/.test(guarded) ? `"${guarded.replace(/"/g, '""')}"` : guarded;
}

export function csvText(rows: (string | number | null | undefined)[][]): string {
  return `\uFEFF${rows.map((row) => row.map(csvCell).join(",")).join("\r\n")}\r\n`;
}

export function kwhToWh(value: unknown): number | null {
  const text = typeof value === "number" && Number.isFinite(value) ? String(value) : typeof value === "string" ? value.trim() : "";
  if (!/^\d+(\.\d{1,3})?$/.test(text)) return null;
  const [whole, part = ""] = text.split(".");
  const wh = Number(whole) * 1000 + Number(part.padEnd(3, "0"));
  return Number.isSafeInteger(wh) && wh <= 10_000_000 ? wh : null;
}

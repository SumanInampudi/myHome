import { formatDate, formatMonth } from "../../format";
import type { PeriodId } from "./PeriodPicker";

export type TrendGrain = "day" | "month" | "year";

export const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

/** Monday-first weekday index for a YYYY-MM-DD calendar day. */
export function weekdayIndex(iso: string): number {
  const [y, m, d] = iso.split("-").map(Number);
  const utc = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return utc === 0 ? 6 : utc - 1;
}

export function groupSums(rows: { name: string; totalCents: number }[]): { name: string; totalCents: number; share: number }[] {
  const total = rows.reduce((sum, row) => sum + row.totalCents, 0) || 1;
  return rows
    .slice()
    .sort((a, b) => b.totalCents - a.totalCents || a.name.localeCompare(b.name))
    .map((row) => ({ ...row, share: row.totalCents / total }));
}

function daySpan(from: string, to: string): number {
  const [y1, m1, d1] = from.split("-").map(Number);
  const [y2, m2, d2] = to.split("-").map(Number);
  const a = Date.UTC(y1, m1 - 1, d1);
  const b = Date.UTC(y2, m2 - 1, d2);
  return Math.max(0, Math.round((b - a) / 86_400_000));
}

/** Pick chart grain from the selected period, falling back to the data span for all-time. */
export function chooseTrendGrain(period: PeriodId, dates: string[], from?: string, to?: string): TrendGrain {
  if (period === "week" || period === "month") return "day";
  if (period === "year") return "month";
  if (period === "custom" && from && to) {
    const span = daySpan(from, to);
    if (span <= 45) return "day";
    if (span <= 750) return "month";
    return "year";
  }
  if (dates.length === 0) return "month";
  const sorted = [...dates].sort();
  const span = daySpan(sorted[0], sorted[sorted.length - 1]);
  if (span <= 45) return "day";
  if (span <= 750) return "month";
  return "year";
}

export function trendBucket(iso: string, grain: TrendGrain): string {
  if (grain === "day") return iso;
  if (grain === "month") return iso.slice(0, 7);
  return iso.slice(0, 4);
}

export function trendLabel(key: string, grain: TrendGrain): string {
  if (grain === "day") return formatDate(key).slice(0, 5);
  if (grain === "month") {
    const month = Number(key.slice(5, 7));
    const label = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][month - 1] ?? formatMonth(key);
    return key.length === 7 ? label : key;
  }
  return key;
}

export function trendTitle(grain: TrendGrain): { heading: string; lede: string } {
  if (grain === "day") return { heading: "Day by day", lede: "Each bar is one calendar day in this period." };
  if (grain === "month") return { heading: "Month by month", lede: "Totals rolled up by month." };
  return { heading: "Year by year", lede: "Totals rolled up by calendar year." };
}

export function buildTrend(
  datesAndCents: { date: string; amountCents: number }[],
  grain: TrendGrain,
  _from?: string,
  _to?: string,
): { key: string; label: string; totalCents: number }[] {
  const map = new Map<string, number>();
  for (const row of datesAndCents) {
    const key = trendBucket(row.date, grain);
    map.set(key, (map.get(key) ?? 0) + row.amountCents);
  }
  const keys = [...map.keys()].sort().filter((key) => (map.get(key) ?? 0) > 0);
  const capped = grain === "day" ? keys.slice(-31) : grain === "month" ? keys.slice(-18) : keys.slice(-12);
  return capped.map((key) => ({ key, label: trendLabel(key, grain), totalCents: map.get(key) ?? 0 }));
}

export function weekdayTotals(datesAndCents: { date: string; amountCents: number }[]): { name: string; totalCents: number }[] {
  const totals = WEEKDAYS.map(() => 0);
  for (const row of datesAndCents) {
    totals[weekdayIndex(row.date)] += row.amountCents;
  }
  return WEEKDAYS.map((name, index) => ({ name, totalCents: totals[index] }));
}

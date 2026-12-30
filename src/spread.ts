import { addMonths, formatMonthLong } from "./format";
import type { Expense } from "./types";

export const MAX_SPREAD_MONTHS = 60;

/** Form state. An empty start month follows the payment date. */
export type SpreadDraft = { on: boolean; months: string; from: string };

export const NO_SPREAD: SpreadDraft = { on: false, months: "12", from: "" };

export function isSpread(entry: Expense): boolean {
  return (entry.spreadMonths ?? 1) > 1;
}

export function spreadDraftOf(entry: Expense): SpreadDraft {
  if (!isSpread(entry)) return NO_SPREAD;
  const from = entry.spreadFrom ?? entry.spentOn.slice(0, 7);
  return { on: true, months: String(entry.spreadMonths), from: from === entry.spentOn.slice(0, 7) ? "" : from };
}

export function spreadMonthsOf(draft: SpreadDraft): number | null {
  const months = Number(draft.months);
  return Number.isInteger(months) && months >= 2 && months <= MAX_SPREAD_MONTHS ? months : null;
}

export function spreadBody(draft: SpreadDraft, spentOn: string): { spreadMonths: number; spreadFrom: string | null } {
  if (!draft.on) return { spreadMonths: 1, spreadFrom: null };
  const months = spreadMonthsOf(draft);
  if (months == null) throw new Error(`Spread this expense over 2 to ${MAX_SPREAD_MONTHS} months.`);
  return { spreadMonths: months, spreadFrom: draft.from || spentOn.slice(0, 7) };
}

export function sharesOf(amountCents: number, months: number, from: string): { month: string; cents: number }[] {
  const each = Math.floor(amountCents / months);
  return Array.from({ length: months }, (_, i) => ({ month: addMonths(from, i), cents: i === months - 1 ? amountCents - each * (months - 1) : each }));
}

export function spreadOfEntry(entry: Expense) {
  const months = entry.spreadMonths ?? 1;
  const from = entry.spreadFrom ?? entry.spentOn.slice(0, 7);
  return { months, from, to: addMonths(from, months - 1), shares: sharesOf(entry.amountCents, months, from) };
}

/** What is still unused after the given month. */
export function spreadLeft(entry: Expense, month: string): number {
  return spreadOfEntry(entry).shares.reduce((sum, share) => (share.month > month ? sum + share.cents : sum), 0);
}

export function shortMonth(month: string): string {
  return `${formatMonthLong(month).slice(0, 3)} ${month.slice(0, 4)}`;
}

export function spreadRange(from: string, to: string): string {
  return `${shortMonth(from)} – ${shortMonth(to)}`;
}

export function spreadTag(entry: Expense): string {
  return isSpread(entry) ? `Covers ${entry.spreadMonths} months` : "";
}

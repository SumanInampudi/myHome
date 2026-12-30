import { numberOf } from "./db";
import { InputError } from "./errors";
import type { BookDb } from "./types";

export const MAX_SPREAD_MONTHS = 60;

export type Spread = { months: number; from: string | null };

function shift(month: string, delta: number): string {
  const date = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)) - 1 + delta, 1));
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`;
}

function validMonth(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}$/.test(value)) return false;
  const year = Number(value.slice(0, 4));
  const month = Number(value.slice(5, 7));
  return month >= 1 && month <= 12 && year >= 1900 && year <= 2100;
}

export function spreadOf(row: { spread_months?: number | null; spread_from?: string | null; spent_on: string }): Spread {
  const months = numberOf(row.spread_months ?? 1);
  if (months <= 1) return { months: 1, from: null };
  return { months, from: row.spread_from || row.spent_on.slice(0, 7) };
}

/** Reads how many months an expense covers. Older clients that omit it keep what was saved. */
export function readSpread(input: Record<string, unknown>, spentOn: string, previous: Spread = { months: 1, from: null }): Spread {
  if (input.spreadMonths === undefined) return previous;
  const months = input.spreadMonths ?? 1;
  if (typeof months !== "number" || !Number.isInteger(months) || months < 1 || months > MAX_SPREAD_MONTHS) {
    throw new InputError(`Spread an expense over 2 to ${MAX_SPREAD_MONTHS} months.`);
  }
  if (months === 1) return { months: 1, from: null };
  const from = input.spreadFrom ?? spentOn.slice(0, 7);
  if (!validMonth(from)) throw new InputError("Choose the month this expense starts covering.");
  return { months, from };
}

export function spreadText(spread: Spread): string {
  if (spread.months <= 1 || !spread.from) return "—";
  return `${spread.months} months from ${spread.from.slice(5, 7)}/${spread.from.slice(0, 4)}`;
}

/** Equal monthly shares; the last month takes any leftover paise. */
export function spreadShares(amountCents: number, spread: Spread): { month: string; cents: number }[] {
  if (spread.months <= 1 || !spread.from) return [];
  const each = Math.floor(amountCents / spread.months);
  const from = spread.from;
  return Array.from({ length: spread.months }, (_, i) => ({
    month: shift(from, i),
    cents: i === spread.months - 1 ? amountCents - each * (spread.months - 1) : each,
  }));
}

export type SpreadMove = { expenseId: string; spentOn: string; categoryId: string; categoryName: string; month: string; cents: number };

/** Differences that turn paid-on totals into covered-month totals. */
export async function spreadMoves(db: BookDb): Promise<SpreadMove[]> {
  const { results } = await db
    .prepare(
      `SELECT e.id, e.category_id, c.name, e.amount_cents, e.spent_on, e.spread_months, e.spread_from
       FROM expenses e JOIN expense_categories c ON c.id = e.category_id
       WHERE e.spread_months > 1`,
    )
    .all<{ id: string; category_id: string; name: string; amount_cents: number; spent_on: string; spread_months: number; spread_from: string | null }>();
  const moves: SpreadMove[] = [];
  for (const row of results) {
    const base = { expenseId: row.id, spentOn: row.spent_on, categoryId: row.category_id, categoryName: row.name };
    const amount = numberOf(row.amount_cents);
    moves.push({ ...base, month: row.spent_on.slice(0, 7), cents: -amount });
    for (const share of spreadShares(amount, spreadOf(row))) moves.push({ ...base, month: share.month, cents: share.cents });
  }
  return moves;
}

export function moveCategories(rows: { name: string; totalCents: number }[], moves: SpreadMove[], from: string, to: string) {
  const totals = new Map<string, number>();
  for (const row of rows) totals.set(row.name, (totals.get(row.name) ?? 0) + row.totalCents);
  for (const move of moves) if (move.month >= from && move.month <= to) totals.set(move.categoryName, (totals.get(move.categoryName) ?? 0) + move.cents);
  return [...totals]
    .filter(([, cents]) => cents > 0)
    .map(([name, totalCents]) => ({ name, totalCents }))
    .sort((a, b) => b.totalCents - a.totalCents || a.name.localeCompare(b.name));
}

export function monthCovered(amountCents: number, spentOn: string, spreadMonths: number, spreadFrom: string | null, month: string): number {
  const spread = spreadOf({ spent_on: spentOn, spread_months: spreadMonths, spread_from: spreadFrom });
  if (spread.months <= 1) return spentOn.slice(0, 7) === month ? amountCents : 0;
  return spreadShares(amountCents, spread).find((share) => share.month === month)?.cents ?? 0;
}

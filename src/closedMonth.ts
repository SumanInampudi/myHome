import { formatMonthLong } from "./format";

export class SaveCancelled extends Error {
  constructor() {
    super("cancelled");
    this.name = "SaveCancelled";
  }
}

/** Returns true when the save should continue. Names each closed month. */
export function confirmClosedMonth(dates: string[], closedMonths: readonly string[]): boolean {
  const closed = new Set(closedMonths);
  const months = [...new Set(dates.map((date) => date.slice(0, 7)).filter((month) => closed.has(month)))].sort();
  if (months.length === 0) return true;
  const named = months.map((month) => formatMonthLong(month)).join(" and ");
  const verb = months.length === 1 ? "is" : "are";
  return window.confirm(`${named} ${verb} closed. Saving will change a closed month.`);
}

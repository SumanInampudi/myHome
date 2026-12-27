import { askConfirm } from "./confirm";
import { formatMonthLong } from "./format";

export class SaveCancelled extends Error {
  constructor() {
    super("cancelled");
    this.name = "SaveCancelled";
  }
}

/** Resolves true when the save should continue. Names each closed month. */
export async function confirmClosedMonth(dates: string[], closedMonths: readonly string[]): Promise<boolean> {
  const closed = new Set(closedMonths);
  const months = [...new Set(dates.map((date) => date.slice(0, 7)).filter((month) => closed.has(month)))].sort();
  if (months.length === 0) return true;
  const named = months.map((month) => formatMonthLong(month)).join(" and ");
  const verb = months.length === 1 ? "is" : "are";
  return askConfirm({
    title: months.length === 1 ? "Closed month" : "Closed months",
    message: `${named} ${verb} closed. Saving will change a closed month.`,
    confirmLabel: "Change anyway",
  });
}

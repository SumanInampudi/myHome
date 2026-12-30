import { dueDate } from "./pure";

export const REPEATS = ["none", "monthly", "yearly"] as const;
export type Repeat = (typeof REPEATS)[number];

export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}

function monthsLater(month: string, delta: number): string {
  const total = Number(month.slice(0, 4)) * 12 + Number(month.slice(5, 7)) - 1 + delta;
  return `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, "0")}`;
}

/** The next due date after the current one that is still ahead of today. */
export function nextDue(dueOn: string, repeat: Exclude<Repeat, "none">, anchorDay: number, today: string): string {
  const step = repeat === "yearly" ? 12 : 1;
  const start = dueOn.slice(0, 7);
  let count = 1;
  let next = dueDate(monthsLater(start, step), anchorDay);
  while (next <= today) {
    count += 1;
    next = dueDate(monthsLater(start, step * count), anchorDay);
  }
  return next;
}

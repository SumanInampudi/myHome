export const CARD_METHOD = "pm-card";

export type CardCycle = {
  dueOn: string;
  daysLeft: number;
  statementOn: string | null;
  dueCents: number;
};

function dayIn(year: number, month: number, day: number): string {
  const first = new Date(Date.UTC(year, month, 1));
  const y = first.getUTCFullYear();
  const m = first.getUTCMonth();
  const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  return `${y}-${String(m + 1).padStart(2, "0")}-${String(Math.min(day, last)).padStart(2, "0")}`;
}

function parts(iso: string): [number, number] {
  const [year, month] = iso.split("-").map(Number);
  return [year, month - 1];
}

/** The next payment due date on or after today, and the closed statement it pays when there is one. */
export function cardCycle(today: string, dueDay: number, statementDay: number | null, owedCents: number): CardCycle {
  const [year, month] = parts(today);
  let dueOn = dayIn(year, month, dueDay);
  if (dueOn < today) dueOn = dayIn(year, month + 1, dueDay);
  const daysLeft = Math.round((Date.parse(dueOn) - Date.parse(today)) / 86_400_000);
  if (statementDay == null) return { dueOn, daysLeft, statementOn: null, dueCents: owedCents };
  const [dueYear, dueMonth] = parts(dueOn);
  let statementOn = dayIn(dueYear, dueMonth, statementDay);
  if (statementOn >= dueOn) statementOn = dayIn(dueYear, dueMonth - 1, statementDay);
  // Before the statement closes there is no bill for this due date yet.
  if (statementOn > today) return { dueOn, daysLeft, statementOn: null, dueCents: 0 };
  return { dueOn, daysLeft, statementOn, dueCents: owedCents };
}

export const TAX_TAG_LABELS = {
  cash: "Cash",
  upi: "UPI",
  bank: "Bank Transfer",
} as const;

export type BudgetLevel = "ok" | "near" | "over";

/** Soft guide: amber from 90%, red above 100%. */
export function budgetLevel(spentCents: number, budgetCents: number | null | undefined): BudgetLevel | null {
  if (!budgetCents || budgetCents <= 0) return null;
  if (spentCents > budgetCents) return "over";
  if (spentCents >= budgetCents * 0.9) return "near";
  return "ok";
}

/** Station pulse ring numbers for this month. */
export function pulseRing(revenueCents: number, expensesCents: number) {
  const kept = revenueCents - expensesCents;
  if (kept < 0) {
    const base = Math.max(expensesCents, 1);
    return { kept, short: true, fraction: Math.min(1, -kept / base) };
  }
  if (revenueCents <= 0) return { kept, short: false, fraction: 0 };
  return { kept, short: false, fraction: Math.min(1, kept / revenueCents) };
}

export function monthElapsed(day: number, daysInMonth: number, minutesIntoDay: number): number {
  if (daysInMonth <= 0) return 0;
  const value = (day - 1 + minutesIntoDay / 1440) / daysInMonth;
  return Math.min(1, Math.max(0, value));
}

export type ConstellationNode = { name: string; totalCents: number; days: number; x: number; y: number; r: number };
export type ConstellationLink = { a: string; b: string; days: number };

/** Circles per expense type sized by spend, placed on a ring (largest first, alternating sides); links are shared days. */
export function constellation(
  rows: { day: string; name: string; totalCents: number }[],
  size: number,
  maxNodes = 14,
): { nodes: ConstellationNode[]; links: ConstellationLink[] } {
  const totals = new Map<string, { cents: number; days: Set<string> }>();
  const byDay = new Map<string, Set<string>>();
  for (const row of rows) {
    const current = totals.get(row.name) ?? { cents: 0, days: new Set<string>() };
    current.cents += row.totalCents;
    current.days.add(row.day);
    totals.set(row.name, current);
    const names = byDay.get(row.day) ?? new Set<string>();
    names.add(row.name);
    byDay.set(row.day, names);
  }
  const ranked = [...totals.entries()]
    .filter(([, value]) => value.cents > 0)
    .sort((a, b) => b[1].cents - a[1].cents || a[0].localeCompare(b[0]))
    .slice(0, maxNodes);
  const keep = new Set(ranked.map(([name]) => name));
  const max = ranked[0]?.[1].cents ?? 1;
  const center = size / 2;
  const maxR = size * 0.11;
  const minR = size * 0.03;
  const ring = size * 0.34;
  const nodes: ConstellationNode[] = ranked.map(([name, value], index) => {
    const r = minR + (maxR - minR) * Math.sqrt(value.cents / max);
    if (index === 0 && ranked.length > 2) return { name, totalCents: value.cents, days: value.days.size, x: center, y: center, r };
    const slots = ranked.length > 2 ? ranked.length - 1 : ranked.length;
    const slot = ranked.length > 2 ? index - 1 : index;
    const angle = -Math.PI / 2 + (slot / Math.max(1, slots)) * Math.PI * 2;
    return { name, totalCents: value.cents, days: value.days.size, x: center + Math.cos(angle) * ring, y: center + Math.sin(angle) * ring, r };
  });
  const pairs = new Map<string, number>();
  for (const names of byDay.values()) {
    const list = [...names].filter((name) => keep.has(name)).sort();
    for (let i = 0; i < list.length; i += 1) {
      for (let j = i + 1; j < list.length; j += 1) {
        const key = `${list[i]}\u0000${list[j]}`;
        pairs.set(key, (pairs.get(key) ?? 0) + 1);
      }
    }
  }
  const links = [...pairs.entries()]
    .map(([key, days]) => {
      const [a, b] = key.split("\u0000");
      return { a, b, days };
    })
    .sort((x, y) => y.days - x.days)
    .slice(0, 24);
  return { nodes, links };
}

export type ChargeRow = { date: string; kwh: string; minutes: string; amount: string; charger?: string; note?: string };

function isoFrom(text: string): string | null {
  const value = text.trim();
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  const indian = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(value);
  let year: number;
  let month: number;
  let day: number;
  if (iso) {
    year = Number(iso[1]);
    month = Number(iso[2]);
    day = Number(iso[3]);
  } else if (indian) {
    day = Number(indian[1]);
    month = Number(indian[2]);
    year = Number(indian[3]);
  } else return null;
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null;
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

/** Pasted rows of date,kwh,minutes,amount[,charger]. Dates as dd/mm/yyyy or yyyy-mm-dd. A header row is skipped. */
export function parseChargeCsv(text: string): { rows: ChargeRow[]; errors: string[] } {
  const rows: ChargeRow[] = [];
  const errors: string[] = [];
  const lines = text.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  lines.forEach((line, index) => {
    const cells = line.split(/[,\t;]/).map((cell) => cell.trim().replace(/^"|"$/g, ""));
    if (index === 0 && /date/i.test(cells[0] ?? "")) return;
    if (cells.length < 4) {
      errors.push(`Line ${index + 1}: needs date, kWh, minutes, amount.`);
      return;
    }
    const date = isoFrom(cells[0]);
    const kwh = cells[1].replace(/kwh/i, "").trim();
    const minutes = cells[2].replace(/min(ute)?s?/i, "").trim();
    const amount = cells[3].replace(/[₹,\s]|rs\.?|inr/gi, "");
    if (!date) errors.push(`Line ${index + 1}: date should be dd/mm/yyyy.`);
    else if (!/^\d+(\.\d{1,3})?$/.test(kwh)) errors.push(`Line ${index + 1}: kWh should be a number like 12.5.`);
    else if (!/^\d+$/.test(minutes)) errors.push(`Line ${index + 1}: minutes should be a whole number.`);
    else if (!/^\d+(\.\d{1,2})?$/.test(amount)) errors.push(`Line ${index + 1}: amount should be rupees like 250.00.`);
    else rows.push({ date, kwh, minutes, amount, charger: cells[4] || undefined });
  });
  return { rows, errors };
}

/** Which item along a horizontal bar sits under x. */
export function indexAt(x: number, width: number, count: number): number {
  if (count <= 0 || width <= 0) return 0;
  return Math.min(count - 1, Math.max(0, Math.floor((x / width) * count)));
}

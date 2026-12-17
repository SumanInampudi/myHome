import { formatDateLong, money } from "../../format";

export function groupByDay<T extends { amountCents: number }>(entries: T[], dateOf: (entry: T) => string) {
  const order: string[] = [];
  const groups = new Map<string, { day: string; entries: T[]; totalCents: number }>();
  for (const entry of entries) {
    const day = dateOf(entry);
    const current = groups.get(day);
    if (current) {
      current.entries.push(entry);
      current.totalCents += entry.amountCents;
    } else {
      order.push(day);
      groups.set(day, { day, entries: [entry], totalCents: entry.amountCents });
    }
  }
  return order.map((day) => groups.get(day)!);
}

export function DayTotal({ day, count, totalCents, span }: { day: string; count: number; totalCents: number; span: number }) {
  const label = count === 1 ? "1 entry" : `${count} entries`;
  return (
    <tr className="day-total">
      <td colSpan={span} data-label="Day">
        <span className="day-label">
          {formatDateLong(day)} <span>{label}</span>
        </span>
      </td>
      <td className="amount" data-label="Day total">
        {money(totalCents)}
      </td>
      <td className="actions" data-label="" />
    </tr>
  );
}

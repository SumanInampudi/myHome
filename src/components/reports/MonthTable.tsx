import { formatMonthLong, money } from "../../format";
import { Empty } from "../ui/Empty";

export function MonthTable({
  rows,
}: {
  rows: { month: string; revenueCents: number; expensesCents: number; investedCents: number }[];
}) {
  const peak = Math.max(...rows.map((row) => Math.abs(row.revenueCents - row.expensesCents)), 1);
  return (
    <section className="panel">
      <h2>The numbers behind the chart</h2>
      {rows.length === 0 ? (
        <Empty>Nothing in this period.</Empty>
      ) : (
        <ul className="month-list">
          {rows.map((row) => {
            const net = row.revenueCents - row.expensesCents;
            return (
              <li key={row.month}>
                <div>
                  <b>{formatMonthLong(row.month)}</b>
                  <span>
                    In {money(row.revenueCents)} · Out {money(row.expensesCents)}
                    {row.investedCents ? ` · Invested ${money(row.investedCents)}` : ""}
                  </span>
                </div>
                <div className="month-net">
                  <i className={net < 0 ? "out" : "in"} style={{ width: `${Math.max(8, (Math.abs(net) / peak) * 100)}%` }} />
                  <b className={net < 0 ? "down" : "in"}>{money(net)}</b>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

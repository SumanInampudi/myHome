import { formatMonthLong, money } from "../../format";

export function TrendChart({
  rows,
}: {
  rows: { month: string; revenueCents: number; expensesCents: number }[];
}) {
  const peak = Math.max(...rows.flatMap((row) => [row.revenueCents, row.expensesCents]), 1);
  if (rows.length === 0) return null;
  return (
    <section className="panel">
      <h2>Month by month</h2>
      <p className="sheet-note">Green is money in. Red is money out. Taller means more rupees.</p>
      <div className="trend" role="img" aria-label="Monthly revenue and expenses">
        {rows.map((row) => (
          <div className="trend-col" key={row.month}>
            <div className="trend-bars">
              <i className="in" style={{ height: `${Math.max(row.revenueCents > 0 ? 4 : 0, (row.revenueCents / peak) * 100)}%` }} title={`Revenue ${money(row.revenueCents)}`} />
              <i className="out" style={{ height: `${Math.max(row.expensesCents > 0 ? 4 : 0, (row.expensesCents / peak) * 100)}%` }} title={`Expenses ${money(row.expensesCents)}`} />
            </div>
            <span>{formatMonthLong(row.month)}</span>
          </div>
        ))}
      </div>
      <div className="mix-key">
        <span>
          <i className="in" /> Revenue
        </span>
        <span>
          <i className="out" /> Expenses
        </span>
      </div>
    </section>
  );
}

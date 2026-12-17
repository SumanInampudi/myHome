import { money } from "../../format";
import { PaymentLabel } from "../NamedLabel";

type Row = { year: string; tag: string; label: string; totalCents: number; count: number };

export function TaxTagTable({ rows }: { rows: Row[] }) {
  const years = [...new Set(rows.map((row) => row.year))].sort().reverse();
  const columns = [...new Map(rows.map((row) => [row.tag, row.label] as const)).entries()].sort((a, b) =>
    a[1].localeCompare(b[1]),
  );
  const cell = (year: string, tag: string) => rows.find((row) => row.year === year && row.tag === tag);
  return (
    <section className="panel table-card">
      <div className="panel-head">
        <h2>Expenses by payment</h2>
        <span>Calendar-year totals, all expenses</span>
      </div>
      {years.length === 0 ? (
        <p className="empty">No expenses yet.</p>
      ) : (
        <table className="ledger compact">
          <thead>
            <tr>
              <th>Year</th>
              {columns.map(([tag, label]) => (
                <th key={tag || "none"} className="amount">
                  {label ? <PaymentLabel name={label} /> : "Not set"}
                </th>
              ))}
              <th className="amount">Total</th>
            </tr>
          </thead>
          <tbody>
            {years.map((year) => (
              <tr key={year}>
                <td data-label="Year">{year}</td>
                {columns.map(([tag, label]) => {
                  const found = cell(year, tag);
                  return (
                    <td key={tag || "none"} className="amount" data-label={label}>
                      {found ? money(found.totalCents) : "—"}
                      {found ? <span className="note">{found.count} lines</span> : null}
                    </td>
                  );
                })}
                <td className="amount" data-label="Total">
                  <b>{money(rows.filter((row) => row.year === year).reduce((sum, row) => sum + row.totalCents, 0))}</b>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}
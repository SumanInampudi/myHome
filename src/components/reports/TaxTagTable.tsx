import { money } from "../../format";
import { TAX_TAG_LABELS } from "../../visuals";

const columns = [
  { tag: "cash", label: TAX_TAG_LABELS.cash },
  { tag: "upi", label: TAX_TAG_LABELS.upi },
  { tag: "bank", label: TAX_TAG_LABELS.bank },
  { tag: "", label: "Not set" },
];

export function TaxTagTable({ rows }: { rows: { year: string; tag: string; totalCents: number; count: number }[] }) {
  const years = [...new Set(rows.map((row) => row.year))].sort().reverse();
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
              {columns.map((column) => (
                <th key={column.tag || "none"} className="amount">
                  {column.label}
                </th>
              ))}
              <th className="amount">Total</th>
            </tr>
          </thead>
          <tbody>
            {years.map((year) => (
              <tr key={year}>
                <td data-label="Year">{year}</td>
                {columns.map((column) => {
                  const found = cell(year, column.tag);
                  return (
                    <td key={column.tag || "none"} className="amount" data-label={column.label}>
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

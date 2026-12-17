import { money } from "../../format";
import { CategoryLabel } from "../NamedLabel";

export function IncomeStatement({
  revenueCents,
  expensesCents,
  netCents,
  byComponent,
  byCategory,
}: {
  revenueCents: number;
  expensesCents: number;
  netCents: number;
  byComponent: { name: string; totalCents: number }[];
  byCategory: { name: string; totalCents: number }[];
}) {
  const scale = Math.max(revenueCents + expensesCents, 1);
  const kept = revenueCents > 0 ? Math.round((netCents / revenueCents) * 100) : null;
  return (
    <section className="panel">
      <div className="ceo-numbers">
        <div>
          <span>Came in</span>
          <strong className="in">{money(revenueCents)}</strong>
        </div>
        <div>
          <span>Went out</span>
          <strong>{money(expensesCents)}</strong>
        </div>
        <div>
          <span>Kept</span>
          <strong className={netCents < 0 ? "down" : "in"}>{money(netCents)}</strong>
          <small>{kept === null ? "No revenue in this period" : `${kept}% of what came in`}</small>
        </div>
      </div>
      <div className="mix" aria-hidden="true">
        <i className="in" style={{ width: `${(revenueCents / scale) * 100}%` }} />
        <i className="out" style={{ width: `${(expensesCents / scale) * 100}%` }} />
      </div>
      <div className="mix-key">
        <span>
          <i className="in" /> Revenue {money(revenueCents)}
        </span>
        <span>
          <i className="out" /> Expenses {money(expensesCents)}
        </span>
      </div>
      <div className="report-split">
        <ShareList title="Where it came from" rows={byComponent} empty="No revenue in this period." />
        <ShareList title="Where it went" rows={byCategory} empty="No expenses in this period." categoryIcons />
      </div>
    </section>
  );
}

function ShareList({
  title,
  rows,
  empty,
  categoryIcons = false,
}: {
  title: string;
  rows: { name: string; totalCents: number }[];
  empty: string;
  categoryIcons?: boolean;
}) {
  const total = rows.reduce((sum, row) => sum + row.totalCents, 0);
  return (
    <div>
      <h3>{title}</h3>
      {rows.length === 0 ? (
        <p className="empty">{empty}</p>
      ) : (
        <ul className="bars">
          {rows.map((row) => {
            const share = total > 0 ? Math.round((row.totalCents / total) * 100) : 0;
            return (
              <li key={row.name}>
                <div className="bar-label">
                  {categoryIcons ? <CategoryLabel name={row.name} /> : <span>{row.name}</span>}
                  <b>
                    {money(row.totalCents)} · {share}%
                  </b>
                </div>
                <div className="bar-track">
                  <i style={{ width: `${share}%` }} />
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

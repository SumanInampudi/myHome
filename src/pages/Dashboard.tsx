import { Link } from "react-router-dom";
import { api } from "../api";
import { Banner, Boot, Button, useTitle } from "../components/ui";
import { money } from "../format";
import type { Summary } from "../types";
import { useLoad } from "../useLoad";

type ReceivablesSummary = {
  totalOwedCents: number;
  openCount: number;
};

type OverviewData = {
  summary: Summary;
  receivables: ReceivablesSummary;
};

const R = 76;
const CIRC = 2 * Math.PI * R;

export function Dashboard() {
  const { data, error, loading, reload } = useLoad<OverviewData>(async () => {
    const [summary, receivables] = await Promise.all([
      api<Summary>("/api/summary"),
      api<ReceivablesSummary>("/api/receivables"),
    ]);
    return { summary, receivables };
  });
  useTitle("Overview · myHome");

  if (loading) return <Boot inline label="Loading…" />;
  if (error || !data) {
    return (
      <div className="page">
        <Banner tone="error">{error || "Could not load overview."}</Banner>
        <Button onClick={() => void reload()}>Try again</Button>
      </div>
    );
  }

  const bankCents = data.summary.revenueCents - data.summary.expensesCents;
  const owedCents = data.receivables.totalOwedCents;
  const expensesCents = data.summary.expensesCents;

  const bankSlice = Math.max(bankCents, 0);
  const total = bankSlice + owedCents + expensesCents;

  const segments = total > 0
    ? [
        { key: "bank", value: bankSlice, cls: "in" },
        { key: "owed", value: owedCents, cls: "owed" },
        { key: "expenses", value: expensesCents, cls: "out" },
      ].filter((s) => s.value > 0)
    : [];

  let offset = 0;

  return (
    <div className="page overview-page">
      <header className="page-head">
        <h1>Overview</h1>
      </header>

      <section className="donut-card" aria-label="Financial overview">
        <div className="donut-wrap">
          <svg className="donut-svg" viewBox="0 0 200 200" role="img" aria-label="Current Bank Balance, Owed amount, and Expenses">
            <circle className="donut-track" cx="100" cy="100" r={R} />
            {segments.map((seg) => {
              const len = (seg.value / total) * CIRC;
              const startAngle = -90 + (offset / total) * 360;
              offset += seg.value;
              return (
                <circle
                  key={seg.key}
                  className={`donut-arc ${seg.cls}`}
                  cx="100"
                  cy="100"
                  r={R}
                  strokeDasharray={`${len} ${CIRC}`}
                  transform={`rotate(${startAngle} 100 100)`}
                />
              );
            })}
          </svg>
          <div className="donut-center">
            <span>Bank balance</span>
            <strong className={bankCents < 0 ? "out" : "in"}>{money(bankCents)}</strong>
          </div>
        </div>

        <div className="donut-stats">
          <Link to="/books/revenue" className="donut-stat">
            <span className="donut-stat-label">
              <i className="fin-dot in" /> Current Bank Balance
            </span>
            <strong className={bankCents < 0 ? "out" : "in"}>{money(bankCents)}</strong>
          </Link>
          <Link to="/books/receivables" className="donut-stat">
            <span className="donut-stat-label">
              <i className="fin-dot owed" /> Owed amount
            </span>
            <strong className="owed">{money(owedCents)}</strong>
          </Link>
          <Link to="/books/expenses" className="donut-stat">
            <span className="donut-stat-label">
              <i className="fin-dot out" /> Expenses
            </span>
            <strong className="out">{money(expensesCents)}</strong>
          </Link>
        </div>
      </section>
    </div>
  );
}

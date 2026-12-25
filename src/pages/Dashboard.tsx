import { Link } from "react-router-dom";
import { api } from "../api";
import { Banner, Boot, Button, useTitle } from "../components/ui";
import { money } from "../format";
import { useLoad } from "../useLoad";

type ReceivablesSummary = {
  totalOwedCents: number;
};

type PayablesSummary = {
  totalOweCents: number;
};

type CashSummary = {
  cashCents: number;
  bankCents: number;
  expensesCents: number;
};

type OverviewData = {
  cash: CashSummary;
  receivables: ReceivablesSummary;
  payables: PayablesSummary;
};

const R = 76;
const CIRC = 2 * Math.PI * R;

export function Dashboard() {
  const { data, error, loading, reload } = useLoad<OverviewData>(async () => {
    const [cash, receivables, payables] = await Promise.all([
      api<CashSummary>("/api/cash"),
      api<ReceivablesSummary>("/api/receivables"),
      api<PayablesSummary>("/api/payables"),
    ]);
    return { cash, receivables, payables };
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

  const bankCents = data.cash.bankCents;
  const cashCents = data.cash.cashCents;
  const owedCents = data.receivables.totalOwedCents;
  const oweCents = data.payables.totalOweCents;
  const expensesCents = data.cash.expensesCents;
  const onHand = bankCents + cashCents;
  const netCents = onHand + owedCents - oweCents;

  const bankSlice = Math.max(bankCents, 0);
  const cashSlice = Math.max(cashCents, 0);
  const total = bankSlice + cashSlice + owedCents + expensesCents;

  const segments = total > 0
    ? [
        { key: "bank", value: bankSlice, cls: "in" },
        { key: "cash", value: cashSlice, cls: "cash" },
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
          <svg className="donut-svg" viewBox="0 0 200 200" role="img" aria-label="Bank, cash, owed amount, and expenses">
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
            <span>Net</span>
            <strong className={netCents < 0 ? "out" : "in"}>{money(netCents)}</strong>
          </div>
        </div>

        <div className="donut-stats">
          <Link to="/books/cash" className="donut-stat">
            <span className="donut-stat-label">
              <i className="fin-dot in" /> Bank
            </span>
            <strong className={bankCents < 0 ? "out" : "in"}>{money(bankCents)}</strong>
          </Link>
          <Link to="/books/cash" className="donut-stat">
            <span className="donut-stat-label">
              <i className="fin-dot cash" /> Cash
            </span>
            <strong className={cashCents < 0 ? "out" : undefined}>{money(cashCents)}</strong>
          </Link>
          <Link to="/books/receivables" className="donut-stat">
            <span className="donut-stat-label">
              <i className="fin-dot owed" /> Owed to me
            </span>
            <strong className="owed">{money(owedCents)}</strong>
          </Link>
          <Link to="/books/payables" className="donut-stat">
            <span className="donut-stat-label">
              <i className="fin-dot out" /> I owe
            </span>
            <strong className="out">{money(oweCents)}</strong>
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

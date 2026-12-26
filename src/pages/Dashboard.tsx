import { Link } from "react-router-dom";
import { api } from "../api";
import { Banner, Boot, Button, useTitle } from "../components/ui";
import { money } from "../format";
import { useLoad } from "../useLoad";

type ReceivablesSummary = {
  totalOwedCents: number;
};

type PayablesSummary = {
  totalDueCents: number;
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

function barWidth(value: number, max: number): string {
  if (max <= 0 || value === 0) return "0%";
  return `${Math.max(4, (Math.abs(value) / max) * 100)}%`;
}

export function Dashboard() {
  const { data, error, loading, reload } = useLoad<OverviewData>(async () => {
    const [cash, receivables, payables] = await Promise.all([
      api<CashSummary>("/api/cash"),
      api<ReceivablesSummary>("/api/receivables"),
      api<PayablesSummary>("/api/payables"),
    ]);
    return { cash, receivables, payables };
  });
  useTitle("Overview · My Pocket");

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
  const oweCents = data.payables.totalDueCents;
  const expensesCents = data.cash.expensesCents;
  const netCents = bankCents + cashCents - oweCents;
  const barMax = Math.max(Math.abs(bankCents), Math.abs(cashCents), Math.abs(owedCents), Math.abs(oweCents), Math.abs(expensesCents), 1);
  const bars = [
    { to: "/books/cash", label: "Bank", cents: bankCents, tone: "in" },
    { to: "/books/cash", label: "Cash", cents: cashCents, tone: "cash" },
    { to: "/books/receivables", label: "Owed to me", cents: owedCents, tone: "owed" },
    { to: "/books/payables", label: "I owe", cents: oweCents, tone: "out" },
    { to: "/books/expenses", label: "Expenses", cents: expensesCents, tone: "spend" },
  ];

  return (
    <div className="page overview-page">
      <header className="page-head">
        <h1>Overview</h1>
      </header>

      <section className="worth-card" aria-label="Financial overview">
        <div className="worth-hero">
          <span>Net</span>
          <strong className={netCents < 0 ? "out" : "in"}>{money(netCents)}</strong>
          <small>Bank + Cash − I owe</small>
        </div>

        <div className="worth-bars" aria-label="Bank, cash, owed to me, I owe, and expenses">
          {bars.map((bar) => (
            <Link key={bar.label} to={bar.to} className="worth-bar-row">
              <span className="worth-bar-label">
                <i className={`fin-dot ${bar.tone}`} />
                {bar.label}
              </span>
              <span className="worth-bar-track" aria-hidden="true">
                <i className={bar.tone} style={{ width: barWidth(bar.cents, barMax) }} />
              </span>
              <strong className={bar.cents < 0 || bar.tone === "out" || bar.tone === "spend" ? "out" : bar.tone === "owed" ? "owed" : bar.tone === "in" ? "in" : undefined}>
                {money(bar.cents)}
              </strong>
            </Link>
          ))}
        </div>
      </section>
    </div>
  );
}

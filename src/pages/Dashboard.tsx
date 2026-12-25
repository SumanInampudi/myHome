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

function share(value: number, total: number): number {
  if (total <= 0 || value <= 0) return 0;
  return (value / total) * 100;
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
  const bankHeld = Math.max(bankCents, 0);
  const cashHeld = Math.max(cashCents, 0);
  const haveCents = bankHeld + cashHeld + owedCents;
  const scaleMax = Math.max(haveCents, oweCents, 1);
  const tilt = Math.max(-10, Math.min(10, ((oweCents - haveCents) / scaleMax) * 10));
  const netCents = bankCents + cashCents + owedCents - oweCents;

  return (
    <div className="page overview-page">
      <header className="page-head">
        <h1>Overview</h1>
      </header>

      <section className="worth-card" aria-label="Financial overview">
        <div className="worth-hero">
          <span>Net</span>
          <strong className={netCents < 0 ? "out" : "in"}>{money(netCents)}</strong>
          <small>Bank + Cash + Owed to me − I owe</small>
        </div>

        <div className="worth-block">
          <p className="worth-kicker">What you have</p>
          <div className="worth-bar" aria-hidden="true">
            {bankHeld > 0 ? <i className="in" style={{ width: `${share(bankHeld, haveCents)}%` }} /> : null}
            {cashHeld > 0 ? <i className="cash" style={{ width: `${share(cashHeld, haveCents)}%` }} /> : null}
            {owedCents > 0 ? <i className="owed" style={{ width: `${share(owedCents, haveCents)}%` }} /> : null}
          </div>
          <Link to="/books/cash" className="worth-row">
            <span><i className="fin-dot in" /> Bank</span>
            <strong className={bankCents < 0 ? "out" : "in"}>{money(bankCents)}</strong>
          </Link>
          <Link to="/books/cash" className="worth-row">
            <span><i className="fin-dot cash" /> Cash</span>
            <strong className={cashCents < 0 ? "out" : undefined}>{money(cashCents)}</strong>
          </Link>
          <Link to="/books/receivables" className="worth-row">
            <span><i className="fin-dot owed" /> Owed to me</span>
            <strong className="owed">{money(owedCents)}</strong>
          </Link>
        </div>

        <div className="worth-block">
          <p className="worth-kicker">What you owe</p>
          <div className="worth-bar owe-track" aria-hidden="true">
            {oweCents > 0 ? <i className="out" style={{ width: `${share(oweCents, scaleMax)}%` }} /> : null}
          </div>
          <Link to="/books/payables" className="worth-row">
            <span><i className="fin-dot out" /> I owe</span>
            <strong className="out">{money(oweCents)}</strong>
          </Link>
        </div>

        <div className="worth-scale" aria-label="Balance scale">
          <div className="scale-side">
            <span>With you</span>
            <strong className="in">{money(haveCents)}</strong>
          </div>
          <div className="scale-rig">
            <div className="scale-beam" style={{ transform: `rotate(${tilt}deg)` }}>
              <i />
              <i />
            </div>
            <div className="scale-stand" />
          </div>
          <div className="scale-side end">
            <span>I owe</span>
            <strong className="out">{money(oweCents)}</strong>
          </div>
        </div>

        <Link to="/books/expenses" className="worth-row expense-row">
          <span><i className="fin-dot out" /> Expenses</span>
          <strong className="out">{money(expensesCents)}</strong>
        </Link>
      </section>
    </div>
  );
}

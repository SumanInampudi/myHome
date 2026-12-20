import { Link } from "react-router-dom";
import { api } from "../api";
import { Banner, Boot, Button, useTitle } from "../components/ui";
import { money } from "../format";
import type { Summary } from "../types";
import { useLoad } from "../useLoad";

type ReceivablesSummary = {
  totalLentCents: number;
  totalRepaidCents: number;
  totalOwedCents: number;
  openCount: number;
};

type OverviewData = {
  summary: Summary;
  receivables: ReceivablesSummary;
};

export function Dashboard() {
  const { data, error, loading, reload } = useLoad<OverviewData>(async () => {
    const [summary, receivables] = await Promise.all([
      api<Summary>("/api/summary"),
      api<ReceivablesSummary>("/api/receivables"),
    ]);
    return { summary, receivables };
  });
  useTitle("Overview · myHome");

  if (loading) return <Boot inline label="Loading the books…" />;
  if (error || !data) {
    return (
      <div className="page">
        <Banner tone="error">{error || "Could not load the books."}</Banner>
        <Button onClick={() => void reload()}>Try again</Button>
      </div>
    );
  }

  const { summary, receivables } = data;
  const netCents = summary.revenueCents - summary.expensesCents;
  const owedCents = receivables.totalOwedCents;
  const totalPictureCents = netCents + owedCents;
  const down = totalPictureCents < 0;
  const month = summary.thisMonth;

  const flowTotal = Math.max(summary.revenueCents + summary.expensesCents + owedCents, 1);
  const revPct = Math.round((summary.revenueCents / flowTotal) * 100);
  const expPct = Math.round((summary.expensesCents / flowTotal) * 100);
  const owedPct = Math.max(0, 100 - revPct - expPct);

  const bayMax = Math.max(summary.revenueCents, summary.expensesCents, owedCents, 1);

  return (
    <div className="page overview-page">
      <header className="page-head">
        <h1>Overview</h1>
      </header>

      <section className={down ? "fin-hero down" : "fin-hero"} aria-label="Financial snapshot">
        <div className="fin-hero-top">
          <div>
            <span className="fin-label">Financial picture</span>
            <strong className={down ? "fin-total down" : "fin-total"}>{money(totalPictureCents)}</strong>
            <p className="fin-formula">
              Net cash flow <b>{money(netCents)}</b> + Owed to me <b>{money(owedCents)}</b>
            </p>
          </div>
          <div className="fin-month-box">
            <span>This month</span>
            <strong className={month.surplusCents < 0 ? "out" : "in"}>{money(month.surplusCents)}</strong>
            <small>
              {money(month.revenueCents)} in · {money(month.expensesCents)} out
            </small>
          </div>
        </div>

        <div className="fin-bar" role="img" aria-label={`Revenue ${revPct}%, Expenses ${expPct}%, Owed to me ${owedPct}%`}>
          {summary.revenueCents > 0 ? (
            <i className="fin-seg in" style={{ flex: summary.revenueCents }} title={`Revenue ${money(summary.revenueCents)}`} />
          ) : null}
          {summary.expensesCents > 0 ? (
            <i className="fin-seg out" style={{ flex: summary.expensesCents }} title={`Expenses ${money(summary.expensesCents)}`} />
          ) : null}
          {owedCents > 0 ? (
            <i className="fin-seg owed" style={{ flex: owedCents }} title={`Owed to me ${money(owedCents)}`} />
          ) : null}
        </div>

        <div className="fin-legend">
          <span>
            <i className="fin-dot in" /> Revenue {money(summary.revenueCents)}
          </span>
          <span>
            <i className="fin-dot out" /> Expenses {money(summary.expensesCents)}
          </span>
          <span>
            <i className="fin-dot owed" /> Owed to me {money(owedCents)}
            {receivables.openCount > 0 ? ` (${receivables.openCount})` : ""}
          </span>
        </div>
      </section>

      <section className="pulse-row pulse-bays">
        <Link to="/books/revenue">
          <span>Revenue</span>
          <b className="in">{money(summary.revenueCents)}</b>
          <span className="bay-tank" aria-hidden="true">
            <i className="in" style={{ height: `${(summary.revenueCents / bayMax) * 100}%` }} />
          </span>
        </Link>
        <Link to="/books/expenses">
          <span>Expenses</span>
          <b className="out">{money(summary.expensesCents)}</b>
          <span className="bay-tank" aria-hidden="true">
            <i className="out" style={{ height: `${(summary.expensesCents / bayMax) * 100}%` }} />
          </span>
        </Link>
        <Link to="/books/receivables">
          <span>Owed to me</span>
          <b className="owed">{money(owedCents)}</b>
          <span className="bay-tank" aria-hidden="true">
            <i className="owed" style={{ height: `${(owedCents / bayMax) * 100}%` }} />
          </span>
        </Link>
      </section>
    </div>
  );
}

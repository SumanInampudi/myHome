import { Link } from "react-router-dom";
import { api } from "../api";
import { BarList } from "../components/ui/BarList";
import { Banner, Boot, Button, useTitle } from "../components/ui";
import { formatDate, money } from "../format";
import type { AttentionItem, Summary } from "../types";
import { useLoad } from "../useLoad";

const attentionPage = {
  expense: "/books/expenses",
  investment: "/books/investments",
  revenue: "/books/revenue",
} as const;

const attentionKind = {
  expense: "Expense",
  investment: "Investment",
  revenue: "Revenue",
} as const;

export function Dashboard() {
  const { data, error, loading, reload } = useLoad(() => api<Summary>("/api/summary"));
  useTitle("Overview · EvLeaf");

  if (loading) return <Boot inline label="Loading the books…" />;
  if (error || !data) {
    return (
      <div className="page">
        <Banner tone="error">{error || "Could not load the books."}</Banner>
        <Button onClick={() => void reload()}>Try again</Button>
      </div>
    );
  }

  const monthNet = data.thisMonth.surplusCents;
  const quiet = data.investmentCount + data.revenueCount + data.expenseCount === 0;
  const keptCents = data.revenueCents - data.expensesCents;
  const showShare = data.partnerPositions.some((row) => row.shareCents != null);

  return (
    <div className="page">
      <header className="page-head">
        <h1>Overview</h1>
      </header>
      <section className={data.positionCents < 0 ? "pulse down" : "pulse"}>
        <span>Position</span>
        <strong>{money(data.positionCents)}</strong>
        <p>
          {money(data.investedCents)} invested + {money(data.revenueCents)} revenue − {money(data.expensesCents)} expenses
        </p>
        <p className="ceo-line">
          {monthNet < 0
            ? `This month the station is short ${money(Math.abs(monthNet))}.`
            : `This month the station kept ${money(monthNet)}.`}
        </p>
      </section>
      <section className="pulse-row">
        <Link to="/books/investments">
          <span>Invested</span>
          <b>{money(data.investedCents)}</b>
        </Link>
        <Link to="/books/revenue">
          <span>Revenue</span>
          <b className="in">{money(data.revenueCents)}</b>
        </Link>
        <Link to="/books/expenses">
          <span>Expenses</span>
          <b>{money(data.expensesCents)}</b>
        </Link>
        <Link to="/books/reports#month-sheet">
          <span>This month</span>
          <b className={monthNet < 0 ? "down" : "in"}>{money(monthNet)}</b>
        </Link>
      </section>
      <section className="panel attention">
        <div className="panel-head">
          <h2>Needs attention</h2>
        </div>
        {data.attention.length === 0 ? (
          <p className="quiet">Nothing needs attention.</p>
        ) : (
          <ul className="attention-list">
            {data.attention.map((item) => (
              <li key={`${item.reason}-${item.kind}-${item.id}`}>
                <AttentionRow item={item} />
              </li>
            ))}
          </ul>
        )}
      </section>
      {quiet ? (
        <div className="start-row">
          <Link className="btn primary" to="/books/expenses">
            Add an expense
          </Link>
          <Link className="btn ghost" to="/books/investments">
            Add an investment
          </Link>
          <Link className="btn ghost" to="/books/revenue">
            Add revenue
          </Link>
        </div>
      ) : (
        <section className="overview-split">
          <section className="panel">
            <div className="panel-head">
              <h2>Partner position</h2>
              <Link className="text-link" to="/books/investments">
                {money(data.investedCents)}
              </Link>
            </div>
            {data.partnerPositions.length === 0 ? (
              <p className="empty">No investments yet.</p>
            ) : (
              <ul className={showShare ? "position-list with-share" : "position-list"}>
                <li className="position-key">
                  <span />
                  <span>Invested</span>
                  {showShare ? <span>{keptCents < 0 ? "Deficit" : "Kept"}</span> : null}
                </li>
                {data.partnerPositions.map((row) => {
                  const share = data.investedCents > 0 ? (row.investedCents / data.investedCents) * 100 : 0;
                  return (
                    <li key={row.name}>
                      <span>
                        {row.name}
                        <i className="share-track" aria-hidden="true">
                          <i style={{ width: `${share}%` }} />
                        </i>
                      </span>
                      <b>{money(row.investedCents)}</b>
                      {row.shareCents == null ? null : <b className={row.shareCents < 0 ? "down" : undefined}>{money(row.shareCents)}</b>}
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
          <section className="panel">
            <div className="panel-head">
              <h2>Expense categories</h2>
              <Link className="text-link" to="/books/expenses">
                {money(data.expensesCents)}
              </Link>
            </div>
            <BarList rows={data.byCategory} empty="No expenses yet." />
          </section>
        </section>
      )}
    </div>
  );
}

function AttentionRow({ item }: { item: AttentionItem }) {
  return (
    <Link to={attentionPage[item.kind]} title={item.note || undefined}>
      <span>
        {attentionKind[item.kind]} · {item.label}
      </span>
      <span>{formatDate(item.date)}</span>
      <span>{item.reason === "receipt" ? "No receipt" : "Needs review"}</span>
      <b>{money(item.amountCents)}</b>
    </Link>
  );
}

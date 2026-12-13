import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../../api";
import { entryHref } from "../../entryLinks";
import { formatDate, money, shiftISODate, todayISO } from "../../format";
import type { Expense, Investment, Revenue } from "../../types";
import { TAX_TAG_LABELS } from "../../visuals";
import { Banner, Boot, Button } from "../ui";
import { useLoad } from "../../useLoad";

type ExpensePage = { entries: Expense[] };
type RevenuePage = { entries: Revenue[] };
type InvestmentPage = { entries: Investment[] };

type DayLine = {
  id: string;
  kind: "expense" | "revenue" | "investment";
  title: string;
  note: string;
  amountCents: number;
  meta: string;
  at: string;
};

export function DayTransactions() {
  const today = todayISO();
  const [day, setDay] = useState(today);
  const expenses = useLoad(() => api<ExpensePage>("/api/expenses"));
  const revenues = useLoad(() => api<RevenuePage>("/api/revenues"));
  const investments = useLoad(() => api<InvestmentPage>("/api/investments"));

  const loading = (expenses.loading && !expenses.data) || (revenues.loading && !revenues.data) || (investments.loading && !investments.data);
  const error = expenses.error || revenues.error || investments.error;

  const dayExpenses = useMemo(
    () => (expenses.data?.entries ?? []).filter((entry) => entry.spentOn === day),
    [expenses.data?.entries, day],
  );
  const dayRevenue = useMemo(
    () => (revenues.data?.entries ?? []).filter((entry) => entry.receivedOn === day),
    [revenues.data?.entries, day],
  );
  const dayInvested = useMemo(
    () => (investments.data?.entries ?? []).filter((entry) => entry.investedOn === day),
    [investments.data?.entries, day],
  );

  const outCents = dayExpenses.reduce((sum, entry) => sum + entry.amountCents, 0);
  const inCents = dayRevenue.reduce((sum, entry) => sum + entry.amountCents, 0);
  const investedCents = dayInvested.reduce((sum, entry) => sum + entry.amountCents, 0);
  const netCents = inCents - outCents;

  const lines = useMemo(() => {
    const rows: DayLine[] = [
      ...dayExpenses.map((entry) => ({
        id: entry.id,
        kind: "expense" as const,
        title: entry.categoryName,
        note: entry.note,
        amountCents: entry.amountCents,
        meta: [entry.taxTag ? TAX_TAG_LABELS[entry.taxTag] : "", entry.enteredByName].filter(Boolean).join(" · "),
        at: entry.createdAt,
      })),
      ...dayRevenue.map((entry) => ({
        id: entry.id,
        kind: "revenue" as const,
        title: entry.componentName,
        note: entry.note,
        amountCents: entry.amountCents,
        meta: entry.enteredByName,
        at: entry.createdAt,
      })),
      ...dayInvested.map((entry) => ({
        id: entry.id,
        kind: "investment" as const,
        title: entry.investorName,
        note: entry.note,
        amountCents: entry.amountCents,
        meta: entry.enteredByName,
        at: entry.createdAt,
      })),
    ];
    return rows.sort((a, b) => b.at.localeCompare(a.at) || a.title.localeCompare(b.title));
  }, [dayExpenses, dayRevenue, dayInvested]);

  const isToday = day === today;
  const label = isToday ? "Today" : formatDate(day);

  function reloadAll() {
    void expenses.reload();
    void revenues.reload();
    void investments.reload();
  }

  return (
    <div className="day-tx">
      <div className="day-tx-nav" role="group" aria-label="Choose day">
        <Button size="small" aria-label="Previous day" onClick={() => setDay((value) => shiftISODate(value, -1))}>
          ‹
        </Button>
        <div className="day-tx-date">
          <strong>{label}</strong>
          <span>{isToday ? "All books activity" : "Earlier day"}</span>
        </div>
        <Button size="small" aria-label="Next day" disabled={isToday} onClick={() => setDay((value) => shiftISODate(value, 1))}>
          ›
        </Button>
        {!isToday ? (
          <Button size="small" onClick={() => setDay(today)}>
            Jump to today
          </Button>
        ) : null}
      </div>

      {loading ? <Boot inline label="Loading today’s books…" /> : null}
      {error ? (
        <>
          <Banner tone="error">{error}</Banner>
          <Button onClick={reloadAll}>Try again</Button>
        </>
      ) : null}

      {!loading ? (
        <>
          <section className={`story-hero ${netCents < 0 ? "down" : ""}`}>
            <p className="story-kicker">{isToday ? "Today’s net" : "Day net"}</p>
            <strong>{money(netCents)}</strong>
            <p>
              {lines.length} {lines.length === 1 ? "transaction" : "transactions"}
              {investedCents ? ` · ${money(investedCents)} invested` : ""}
            </p>
            <div className="day-report-stats">
              <span className="cal-stat in">
                <em>In</em>
                <b>{money(inCents)}</b>
              </span>
              <span className="cal-stat out">
                <em>Out</em>
                <b>{money(outCents)}</b>
              </span>
              <span className="cal-stat">
                <em>Invested</em>
                <b>{money(investedCents)}</b>
              </span>
            </div>
          </section>

          {lines.length === 0 ? (
            <p className="empty">Nothing posted on {formatDate(day)}. Step back a day to scan earlier activity.</p>
          ) : (
            <section className="settle-log">
              <h2>Transactions</h2>
              <ul>
                {lines.map((line) => (
                  <li key={`${line.kind}-${line.id}`}>
                    <time>{line.kind === "expense" ? "Out" : line.kind === "revenue" ? "In" : "Invest"}</time>
                    <span>
                      {line.title}
                      {line.note ? <i>{line.note}</i> : null}
                    </span>
                    <b className={line.kind === "expense" ? "amount-out" : "amount-in"}>{money(line.amountCents)}</b>
                    <Link className="text-btn" to={entryHref(line.kind, line.id)}>
                      Open
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      ) : null}
    </div>
  );
}

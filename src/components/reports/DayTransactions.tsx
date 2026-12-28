import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { api } from "../../api";
import { entryHref } from "../../entryLinks";
import { formatDateLong, money, shiftISODate, todayISO } from "../../format";
import type { Expense, Revenue } from "../../types";
import { EmptyLeaf } from "../EmptyLeaf";
import { Banner, Boot, Button, Icon } from "../ui";
import { CategoryLabel, PaymentLabel } from "../NamedLabel";
import { useLoad } from "../../useLoad";

type ExpensePage = { entries: Expense[] };
type RevenuePage = { entries: Revenue[] };
type FundPage = { funds: { name: string; entries: { id: string; kind: "buy" | "sell"; movedOn: string; amountCents: number; note: string }[] }[] };

function dayQuery(day: string): string {
  return `?lite=1&from=${day}&to=${day}`;
}

type DayLine = {
  id: string;
  kind: "expense" | "revenue" | "investment";
  title: string;
  note: string;
  amountCents: number;
  meta: string;
  paymentMethodName?: string;
  at: string;
};

export function DayTransactions() {
  const today = todayISO();
  const [searchParams, setSearchParams] = useSearchParams();
  const dayParam = searchParams.get("day");
  const [day, setDay] = useState(() => (dayParam && /^\d{4}-\d{2}-\d{2}$/.test(dayParam) ? dayParam : today));
  const expenses = useLoad(() => api<ExpensePage>(`/api/expenses${dayQuery(day)}`), day);
  const revenues = useLoad(() => api<RevenuePage>(`/api/revenues${dayQuery(day)}`), day);
  const funds = useLoad(() => api<FundPage>("/api/funds"));

  useEffect(() => {
    if (dayParam && /^\d{4}-\d{2}-\d{2}$/.test(dayParam) && dayParam !== day) setDay(dayParam);
  }, [dayParam, day]);

  function pickDay(next: string) {
    setDay(next);
    setSearchParams(
      (params) => {
        params.set("view", "today");
        if (next === today) params.delete("day");
        else params.set("day", next);
        return params;
      },
      { replace: true },
    );
  }

  const loading = (expenses.loading && !expenses.data) || (revenues.loading && !revenues.data) || (funds.loading && !funds.data);
  const error = expenses.error || revenues.error || funds.error;

  const dayExpenses = expenses.data?.entries ?? [];
  const dayRevenue = revenues.data?.entries ?? [];
  const dayInvested = useMemo(
    () =>
      (funds.data?.funds ?? []).flatMap((fund) =>
        fund.entries
          .filter((entry) => entry.movedOn === day && entry.kind === "buy")
          .map((entry) => ({ id: entry.id, name: fund.name, note: entry.note, amountCents: entry.amountCents, movedOn: entry.movedOn })),
      ),
    [funds.data?.funds, day],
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
        meta: [entry.paymentMethodName, entry.enteredByName].filter(Boolean).join(" · "),
        paymentMethodName: entry.paymentMethodName,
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
        title: entry.name,
        note: entry.note,
        amountCents: entry.amountCents,
        meta: "Bought",
        at: entry.movedOn,
      })),
    ];
    return rows.sort((a, b) => b.at.localeCompare(a.at) || a.title.localeCompare(b.title));
  }, [dayExpenses, dayRevenue, dayInvested]);

  const isToday = day === today;
  const label = isToday ? "Today" : formatDateLong(day);

  function reloadAll() {
    void expenses.reload();
    void revenues.reload();
    void funds.reload();
  }

  return (
    <div className="day-tx">
      <div className="day-tx-nav" role="group" aria-label="Choose day">
        <Button size="small" aria-label="Previous day" onClick={() => pickDay(shiftISODate(day, -1))}>
          <Icon name="prev" />
        </Button>
        <div className="day-tx-date">
          <strong>{label}</strong>
          <span>{isToday ? "All books activity" : "Earlier day"}</span>
        </div>
        <Button size="small" aria-label="Next day" disabled={isToday} onClick={() => pickDay(shiftISODate(day, 1))}>
          <Icon name="next" />
        </Button>
        {!isToday ? (
          <Button size="small" onClick={() => pickDay(today)}>
            Jump to today
          </Button>
        ) : null}
      </div>

      {loading ? <Boot inline label="Loading today’s books…" /> : null}
      {error ? (
        <>
          <Banner tone="error">{error}</Banner>
          <Button onClick={reloadAll}><Icon name="refresh" /> Try again</Button>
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
              <span className="cal-stat out">
                <b>{money(outCents)}</b>
              </span>
              {inCents > 0 ? (
                <span className="cal-stat in">
                  <b>{money(inCents)}</b>
                </span>
              ) : null}
              {investedCents > 0 ? (
                <span className="cal-stat">
                  <em>Invested</em>
                  <b>{money(investedCents)}</b>
                </span>
              ) : null}
            </div>
          </section>

          {lines.length === 0 ? (
            <p className="empty">
              <EmptyLeaf>Nothing posted on {formatDateLong(day)}. Step back a day to scan earlier activity.</EmptyLeaf>
            </p>
          ) : (
            <section className="settle-log day-tx-log">
              <h2>Transactions</h2>
              <ul>
                {lines.map((line) => (
                  <li key={`${line.kind}-${line.id}`}>
                    <Link className="day-tx-link" to={entryHref(line.kind, line.id, { from: "today", day })}>
                      <span>
                        {line.kind === "expense" ? <CategoryLabel name={line.title} /> : line.title}
                        {line.kind === "expense" && line.paymentMethodName ? (
                          <i>
                            <PaymentLabel name={line.paymentMethodName} />
                          </i>
                        ) : null}
                        {line.note ? <i>{line.note}</i> : null}
                      </span>
                      <b className={line.kind === "expense" ? "amount-out" : "amount-in"}>{money(line.amountCents)}</b>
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

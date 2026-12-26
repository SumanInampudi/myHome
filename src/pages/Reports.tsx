import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { api } from "../api";
import { DayTransactions } from "../components/reports/DayTransactions";
import { ExpenseReports } from "../components/reports/ExpenseReports";
import { PeriodPicker, periodBounds, type PeriodId } from "../components/reports/PeriodPicker";
import { RevenueReports } from "../components/reports/RevenueReports";
import { buildTrend, chooseTrendGrain, trendTitle } from "../components/reports/reportMath";
import { EmptyLeaf } from "../components/EmptyLeaf";
import { Banner, Boot, Button, Icon, PageHeader, useTitle } from "../components/ui";
import { money, monthStartISO, todayISO } from "../format";
import type { Expense, Revenue } from "../types";
import { useLoad } from "../useLoad";

type ReportMenu = "trend" | "expenses" | "revenue" | "today";

const MENU_LEDE: Record<ReportMenu, string> = {
  trend: "In and out by day or month, matching the period you pick.",
  expenses: "Slice expenses by type, payment, and period grain.",
  revenue: "Slice revenue by component, period grain, and weekday.",
  today: "Scan today’s books activity, or step back a day at a time.",
};

function menuFromView(view: string | null): ReportMenu {
  if (view === "today" || view === "expenses" || view === "revenue" || view === "trend") return view;
  return "trend";
}

export function Reports() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [menu, setMenu] = useState<ReportMenu>(() => menuFromView(searchParams.get("view")));
  const [period, setPeriod] = useState<PeriodId>("week");
  const [from, setFrom] = useState(monthStartISO);
  const [to, setTo] = useState(todayISO);

  useEffect(() => {
    setMenu(menuFromView(searchParams.get("view")));
  }, [searchParams]);

  function selectMenu(next: ReportMenu) {
    setMenu(next);
    setSearchParams(
      (params) => {
        if (next === "trend") {
          params.delete("view");
          params.delete("day");
        } else {
          params.set("view", next);
          if (next !== "today") params.delete("day");
        }
        return params;
      },
      { replace: true },
    );
  }
  const range = useMemo(() => periodBounds(period, from, to), [period, from, to]);
  const expenses = useLoad(() => api<{ entries: Expense[] }>("/api/expenses"));
  const revenues = useLoad(() => api<{ entries: Revenue[] }>("/api/revenues"));
  useTitle("Reports · My Pocket");

  const outDated = useMemo(() => {
    return (expenses.data?.entries ?? [])
      .filter((entry) => (!range.from || entry.spentOn >= range.from) && (!range.to || entry.spentOn <= range.to))
      .map((entry) => ({ date: entry.spentOn, amountCents: entry.amountCents }));
  }, [expenses.data?.entries, range.from, range.to]);

  const inDated = useMemo(() => {
    return (revenues.data?.entries ?? [])
      .filter((entry) => (!range.from || entry.receivedOn >= range.from) && (!range.to || entry.receivedOn <= range.to))
      .map((entry) => ({ date: entry.receivedOn, amountCents: entry.amountCents }));
  }, [revenues.data?.entries, range.from, range.to]);

  const grain = useMemo(
    () => chooseTrendGrain(period, [...outDated, ...inDated].map((row) => row.date), range.from, range.to),
    [period, outDated, inDated, range.from, range.to],
  );

  const chart = useMemo(() => {
    const outTrend = buildTrend(outDated, grain, range.from, range.to);
    const inTrend = buildTrend(inDated, grain, range.from, range.to);
    const outMap = new Map(outTrend.map((row) => [row.key, row]));
    const inMap = new Map(inTrend.map((row) => [row.key, row.totalCents]));
    const keys = [...new Set([...outTrend.map((row) => row.key), ...inTrend.map((row) => row.key)])].sort();
    return keys
      .map((key) => {
        const expensesCents = outMap.get(key)?.totalCents ?? 0;
        const revenueCents = inMap.get(key) ?? 0;
        const label = outMap.get(key)?.label ?? inTrend.find((row) => row.key === key)?.label ?? key;
        return { key, label, revenueCents, expensesCents, netCents: revenueCents - expensesCents };
      })
      .filter((row) => row.revenueCents > 0 || row.expensesCents > 0);
  }, [outDated, inDated, grain, range.from, range.to]);

  const peak = Math.max(...chart.flatMap((row) => [row.revenueCents, row.expensesCents]), 1);
  const copy = trendTitle(grain);
  const loading = (expenses.loading && !expenses.data) || (revenues.loading && !revenues.data);
  const error = expenses.error || revenues.error;

  function reload() {
    void expenses.reload();
    void revenues.reload();
  }

  return (
    <div className="page reports-story">
      <PageHeader title="Reports" lede={MENU_LEDE[menu]} />

      <div className="report-menu" role="tablist" aria-label="Report views">
        <Button pressed={menu === "trend"} onClick={() => selectMenu("trend")}>
          <Icon name="chart" />
          <span>In & out</span>
        </Button>
        <Button pressed={menu === "expenses"} onClick={() => selectMenu("expenses")}>
          <Icon name="cash" />
          <span>Expenses</span>
        </Button>
        <Button pressed={menu === "revenue"} onClick={() => selectMenu("revenue")}>
          <Icon name="bank" />
          <span>Revenue</span>
        </Button>
        <Button pressed={menu === "today"} onClick={() => selectMenu("today")}>
          <Icon name="calendar" />
          <span>Today</span>
        </Button>
      </div>

      {menu !== "today" ? (
        <PeriodPicker period={period} from={from} to={to} onPeriod={setPeriod} onFrom={setFrom} onTo={setTo} />
      ) : null}

      {menu === "expenses" ? (
        <ExpenseReports period={period} from={from} to={to} />
      ) : menu === "revenue" ? (
        <RevenueReports period={period} from={from} to={to} />
      ) : menu === "today" ? (
        <DayTransactions />
      ) : (
        <>
          {loading ? <Boot inline label="Loading the report…" /> : null}
          {error ? (
            <>
              <Banner tone="error">{error}</Banner>
              <Button onClick={reload}>
                <Icon name="refresh" /> Try again
              </Button>
            </>
          ) : null}

          {!loading ? (
            <section className="story-panel">
              <h2>{copy.heading}</h2>
              <p className="story-lede">
                {grain === "day"
                  ? "Each date shows what came in and what went out."
                  : grain === "month"
                    ? "Each month shows what came in and what went out."
                    : "Green came in. Soft red went out. The number under each bar is what you kept."}
              </p>
              {chart.length === 0 ? (
                <p className="empty">
                  <EmptyLeaf>No activity in this period yet.</EmptyLeaf>
                </p>
              ) : (
                <>
                  <div className="story-trend story-turn" key={`${period}-${grain}`} role="img" aria-label={copy.heading}>
                    {chart.map((row) => (
                      <div className="story-trend-col" key={row.key}>
                        <div className="story-trend-bars">
                          <i
                            className="in"
                            style={{ height: `${Math.max(row.revenueCents > 0 ? 6 : 0, (row.revenueCents / peak) * 100)}%` }}
                            title={`In ${money(row.revenueCents)}`}
                          />
                          <i
                            className="out"
                            style={{ height: `${Math.max(row.expensesCents > 0 ? 6 : 0, (row.expensesCents / peak) * 100)}%` }}
                            title={`Out ${money(row.expensesCents)}`}
                          />
                        </div>
                        <span>{row.label}</span>
                        <b className={row.netCents < 0 ? "down" : "in"}>{money(row.netCents)}</b>
                      </div>
                    ))}
                  </div>
                  <div className="mix-key">
                    <span>
                      <i className="in" /> In
                    </span>
                    <span>
                      <i className="out" /> Out
                    </span>
                  </div>
                </>
              )}
            </section>
          ) : null}
        </>
      )}
    </div>
  );
}

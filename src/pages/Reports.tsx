import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { api } from "../api";
import { getSettings } from "../settings";
import { DayTransactions } from "../components/reports/DayTransactions";
import { ExpenseReports } from "../components/reports/ExpenseReports";
import { MonthSheet } from "../components/reports/MonthSheet";
import { PeriodPicker, periodBounds, type PeriodId } from "../components/reports/PeriodPicker";
import { RevenueReports } from "../components/reports/RevenueReports";
import { PageHelp } from "../components/help/PageHelp";
import { buildTrend, chooseTrendGrain, trendTitle } from "../components/reports/reportMath";
import { EmptyLeaf } from "../components/EmptyLeaf";
import { Banner, Boot, Button, Icon, PageHeader, useTitle } from "../components/ui";
import { money, monthStartISO, todayISO } from "../format";
import { isSpread, spreadOfEntry } from "../spread";
import type { Expense } from "../types";
import { useLoad } from "../useLoad";

type DayTotals = { out: { date: string; amountCents: number }[]; in: { date: string; amountCents: number }[] };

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
  const [period, setPeriod] = useState<PeriodId>(() => getSettings().reportPeriod);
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
  const totals = useLoad(() => {
    const query = new URLSearchParams();
    if (range.from) query.set("from", range.from);
    if (range.to) query.set("to", range.to);
    const text = query.toString();
    const suffix = text ? `?${text}` : "";
    return api<DayTotals>(`/api/day-totals${suffix}`);
  }, `${range.from ?? ""}-${range.to ?? ""}`);
  const expenses = useLoad(() => api<{ entries: Expense[] }>("/api/expenses?lite=1"), "reports-expenses");
  useTitle("Reports · My Pocket");

  const paidOut = totals.data?.out ?? [];
  const inDated = totals.data?.in ?? [];

  const grain = useMemo(
    () => chooseTrendGrain(period, [...paidOut, ...inDated].map((row) => row.date), range.from, range.to),
    [period, paidOut, inDated, range.from, range.to],
  );

  const outDated = useMemo(() => {
    if (grain === "day") return paidOut;
    const rows = new Map<string, number>();
    for (const entry of expenses.data?.entries ?? []) {
      if (!isSpread(entry)) {
        if (range.from && entry.spentOn < range.from) continue;
        if (range.to && entry.spentOn > range.to) continue;
        rows.set(entry.spentOn, (rows.get(entry.spentOn) ?? 0) + entry.amountCents);
        continue;
      }
      for (const share of spreadOfEntry(entry).shares) {
        const day = share.month === entry.spentOn.slice(0, 7) ? entry.spentOn : `${share.month}-01`;
        if (range.from && day < range.from) continue;
        if (range.to && day > range.to) continue;
        rows.set(day, (rows.get(day) ?? 0) + share.cents);
      }
    }
    return [...rows.entries()].map(([date, amountCents]) => ({ date, amountCents }));
  }, [grain, paidOut, expenses.data, range.from, range.to]);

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
  const loading = (totals.loading && !totals.data) || (grain !== "day" && expenses.loading && !expenses.data);
  const error = totals.error || (grain !== "day" ? expenses.error : "");

  function reload() {
    void totals.reload();
    void expenses.reload();
  }

  return (
    <div className="page reports-story">
      <PageHeader
        title="Reports"
        lede={MENU_LEDE[menu]}
        action={
          <span className="form-actions">
            <PageHelp />
            <Link className="title-chip" to="/books/statement" title="Monthly and yearly statement">
              <Icon name="pdf" /> Statement
            </Link>
          </span>
        }
      />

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
          <MonthSheet />
        </>
      )}
    </div>
  );
}

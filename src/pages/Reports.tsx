import { useMemo, useState } from "react";
import { api } from "../api";
import { BalanceSheet } from "../components/reports/BalanceSheet";
import { IncomeStatement } from "../components/reports/IncomeStatement";
import { MonthTable } from "../components/reports/MonthTable";
import { TrendChart } from "../components/reports/TrendChart";
import { MonthSheet } from "../components/reports/MonthSheet";
import { PeriodPicker, type PeriodId } from "../components/reports/PeriodPicker";
import { Banner, Boot, Button, PageHeader, useTitle } from "../components/ui";
import { monthStartISO, todayISO, yearStartISO } from "../format";
import { useLoad } from "../useLoad";

type Report = {
  balance: {
    cashCents: number;
    capitalCents: number;
    surplusCents: number;
    partners: { name: string; totalCents: number }[];
  };
  income: {
    revenueCents: number;
    expensesCents: number;
    netCents: number;
    byCategory: { name: string; totalCents: number }[];
    byComponent: { name: string; totalCents: number }[];
  };
  months: { month: string; revenueCents: number; expensesCents: number; investedCents: number }[];
};

function bounds(period: PeriodId, from: string, to: string): { from?: string; to?: string } {
  if (period === "month") return { from: monthStartISO(), to: todayISO() };
  if (period === "year") return { from: yearStartISO(), to: todayISO() };
  if (period === "custom") return { from, to };
  return {};
}

export function Reports() {
  const [period, setPeriod] = useState<PeriodId>("all");
  const [from, setFrom] = useState(monthStartISO);
  const [to, setTo] = useState(todayISO);
  const query = useMemo(() => {
    const range = bounds(period, from, to);
    const params = new URLSearchParams();
    if (range.from) params.set("from", range.from);
    if (range.to) params.set("to", range.to);
    const text = params.toString();
    return text ? `/api/reports?${text}` : "/api/reports";
  }, [period, from, to]);
  const { data, error, loading, reload } = useLoad(() => api<Report>(query), query);
  useTitle("Reports · EvLeaf");

  return (
    <div className="page">
      <div className="print-hide">
        <PageHeader title="Reports" lede="What came in, what went out, and the cash left. Dates follow India Standard Time." />
        <PeriodPicker period={period} from={from} to={to} onPeriod={setPeriod} onFrom={setFrom} onTo={setTo} />
      </div>
      <MonthSheet />
      <div className="print-hide">
        {loading && !data ? <Boot inline label="Loading the report…" /> : null}
        {error ? (
          <>
            <Banner tone="error">{error}</Banner>
            <Button onClick={() => void reload()}>Try again</Button>
          </>
        ) : null}
        {data ? (
          <>
            <IncomeStatement {...data.income} />
            <div className="stack-gap">
              <TrendChart rows={data.months} />
              <BalanceSheet {...data.balance} />
              <MonthTable rows={data.months} />
            </div>
          </>
        ) : null}
      </div>
    </div>
  );
}

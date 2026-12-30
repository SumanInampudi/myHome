import { useChartReplay } from "./useChartReplay";
import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../../api";
import { entryHref } from "../../entryLinks";
import { formatDateLong, formatDateShort, formatPeriodRange, money, todayISO } from "../../format";
import type { Expense } from "../../types";
import { Banner, Boot, Button, Icon } from "../ui";
import { CategoryLabel, PaymentLabel } from "../NamedLabel";
import { useLoad } from "../../useLoad";
import { isSpread, spreadOfEntry } from "../../spread";
import { MoneyTrend } from "./MoneyTrend";
import { periodBounds, type PeriodId } from "./PeriodPicker";
import { buildTrend, buildTrendSeries, chooseTrendGrain, groupSums, inclusiveDays, previousPeriodBounds, trendBucket, weekdayTotals } from "./reportMath";
import { EnteredBy } from "./EnteredBy";
import { SpendLine } from "./SpendLine";

type Covered = Expense & { spentOn: string; amountCents: number };

function inRange(day: string, from?: string, to?: string): boolean {
  if (from && day < from) return false;
  if (to && day > to) return false;
  return true;
}

function coveredOf(entries: Expense[], from?: string, to?: string): Covered[] {
  const rows: Covered[] = [];
  for (const entry of entries) {
    if (!isSpread(entry)) {
      if (inRange(entry.spentOn, from, to)) rows.push(entry);
      continue;
    }
    for (const share of spreadOfEntry(entry).shares) {
      const day = share.month === entry.spentOn.slice(0, 7) ? entry.spentOn : `${share.month}-01`;
      if (inRange(day, from, to)) rows.push({ ...entry, spentOn: day, amountCents: share.cents });
    }
  }
  return rows;
}

type ExpensePage = { entries: Expense[] };

const TOP_TYPES = 5;
const LINES_AT_FIRST = 8;

function paymentKey(entry: Expense): string {
  return entry.paymentMethodId ?? "unset";
}

function paymentLabelForKey(entries: Expense[], key: string): string {
  if (key === "unset") return "Not set";
  const match = entries.find((entry) => paymentKey(entry) === key);
  return match?.paymentMethodName || "Not set";
}

function spentPhrase(period: PeriodId, from?: string, to?: string): string {
  if (period === "week") return "this week";
  if (period === "month") return "this month";
  if (period === "year") return "this year";
  if (period === "custom") return `from ${formatPeriodRange(from, to)}`;
  return "in total";
}

function comparePhrase(period: PeriodId): string {
  if (period === "week") return "the same days last week";
  if (period === "month") return "the same days last month";
  if (period === "year") return "the same days last year";
  return "the previous range";
}

function Change({ now, before }: { now: number; before: number | undefined }) {
  if (before === undefined) return null;
  if (before === 0 && now > 0) return <span className="exp-change up">new</span>;
  if (now === before) return <span className="exp-change">same</span>;
  const up = now > before;
  return (
    <span className={`exp-change ${up ? "up" : "down"}`} title={up ? "More than before" : "Less than before"}>
      {up ? "▲" : "▼"} {money(Math.abs(now - before))}
    </span>
  );
}

function Lines({ lines }: { lines: Expense[] }) {
  const [all, setAll] = useState(false);
  const shown = all ? lines : lines.slice(0, LINES_AT_FIRST);
  return (
    <>
      <ul className="exp-lines">
        {shown.map((entry) => (
          <li key={`${entry.id}-${entry.spentOn}`}>
            <time dateTime={entry.spentOn}>{formatDateShort(entry.spentOn)}</time>
            <span>{entry.note.trim() || entry.paymentMethodName || "—"}</span>
            <b className="amount-out">{money(entry.amountCents)}</b>
            <Link className="text-btn" to={entryHref("expense", entry.id)}>
              Open
            </Link>
          </li>
        ))}
      </ul>
      {lines.length > LINES_AT_FIRST ? (
        <button type="button" className="text-btn exp-lines-more" onClick={() => setAll((open) => !open)}>
          {all ? "Show fewer" : `Show all ${lines.length}`}
        </button>
      ) : null}
    </>
  );
}

export function ExpenseReports({ period, from, to }: { period: PeriodId; from: string; to: string }) {
  const range = useMemo(() => periodBounds(period, from, to), [period, from, to]);
  const previous = useMemo(() => previousPeriodBounds(period, range.from, range.to), [period, range.from, range.to]);
  const { data, error, loading, reload } = useLoad(() => api<ExpensePage>("/api/expenses?lite=1"), "all");
  const [payment, setPayment] = useState<string | null>(null);
  const [openType, setOpenType] = useState<string | null>(null);
  const [showAllTypes, setShowAllTypes] = useState(false);
  const [chartKey, setChartKey] = useState<string | null>(null);

  useEffect(() => {
    setChartKey(null);
    setOpenType(null);
  }, [period, from, to]);

  const entries = data?.entries ?? [];

  const paid = useMemo(
    () =>
      entries.filter((entry) => {
        if (range.from && entry.spentOn < range.from) return false;
        if (range.to && entry.spentOn > range.to) return false;
        return !payment || paymentKey(entry) === payment;
      }),
    [entries, range.from, range.to, payment],
  );

  const filtered = useMemo(
    () => coveredOf(entries, range.from, range.to).filter((entry) => !payment || paymentKey(entry) === payment),
    [entries, range.from, range.to, payment],
  );

  const before = useMemo(() => {
    if (!previous) return null;
    const byType = new Map<string, number>();
    let total = 0;
    for (const entry of coveredOf(entries, previous.from, previous.to)) {
      if (payment && paymentKey(entry) !== payment) continue;
      total += entry.amountCents;
      byType.set(entry.categoryName, (byType.get(entry.categoryName) ?? 0) + entry.amountCents);
    }
    return { total, byType };
  }, [entries, previous, payment]);

  const totalCents = filtered.reduce((sum, entry) => sum + entry.amountCents, 0);
  const dated = useMemo(() => filtered.map((entry) => ({ date: entry.spentOn, amountCents: entry.amountCents })), [filtered]);
  const spanDays = useMemo(() => {
    if (range.from && range.to) return inclusiveDays(range.from, range.to);
    const dates = dated.map((row) => row.date).sort();
    return dates.length ? inclusiveDays(dates[0], todayISO()) : 1;
  }, [dated, range.from, range.to]);

  const byType = useMemo(() => {
    const map = new Map<string, number>();
    for (const entry of filtered) map.set(entry.categoryName, (map.get(entry.categoryName) ?? 0) + entry.amountCents);
    return groupSums([...map.entries()].map(([name, cents]) => ({ name, totalCents: cents })));
  }, [filtered]);

  const byPayment = useMemo(() => {
    const map = new Map<string, { label: string; totalCents: number }>();
    for (const entry of paid) {
      const key = paymentKey(entry);
      const current = map.get(key) ?? { label: entry.paymentMethodName || "Not set", totalCents: 0 };
      current.totalCents += entry.amountCents;
      map.set(key, current);
    }
    const keys = new Map([...map.entries()].map(([key, value]) => [value.label, key]));
    return groupSums([...map.values()].map((row) => ({ name: row.label, totalCents: row.totalCents }))).map((row) => ({ ...row, key: keys.get(row.name) ?? null }));
  }, [paid]);

  const grain = useMemo(() => chooseTrendGrain(period, dated.map((row) => row.date), range.from, range.to), [period, dated, range.from, range.to]);
  const trend = useMemo(() => buildTrend(dated, grain, range.from, range.to), [dated, grain, range.from, range.to]);
  const lineRows = useMemo(() => buildTrendSeries(dated, grain, range.from, range.to), [dated, grain, range.from, range.to]);
  const byWeekday = useMemo(() => weekdayTotals(paid.map((entry) => ({ date: entry.spentOn, amountCents: entry.amountCents }))), [paid]);
  const weekdayPeak = Math.max(...byWeekday.map((row) => row.totalCents), 1);
  const newest = (a: Expense, b: Expense) => b.spentOn.localeCompare(a.spentOn) || b.amountCents - a.amountCents;
  const largest = useMemo(() => [...paid].sort((a, b) => b.amountCents - a.amountCents || b.spentOn.localeCompare(a.spentOn)).slice(0, 5), [paid]);
  const chartLines = useMemo(() => (chartKey ? filtered.filter((entry) => trendBucket(entry.spentOn, grain) === chartKey).sort(newest) : []), [chartKey, filtered, grain]);

  const visibleTypes = showAllTypes || byType.length <= TOP_TYPES + 1 ? byType : byType.slice(0, TOP_TYPES);
  const hiddenTypes = byType.length - visibleTypes.length;
  const hiddenCents = byType.slice(visibleTypes.length).reduce((sum, row) => sum + row.totalCents, 0);

  const replay = useChartReplay(`${period}-${from}-${to}`);

  return (
    <div className="expense-reports" ref={replay}>
      {loading && !data ? <Boot inline label="Loading expenses…" /> : null}
      {error ? (
        <>
          <Banner tone="error">{error}</Banner>
          <Button onClick={() => void reload()}>
            <Icon name="refresh" /> Try again
          </Button>
        </>
      ) : null}

      {data ? (
        <>
          <section className="exp-headline" aria-label="Expense summary">
            <h2>
              <strong>{money(totalCents)}</strong> spent {spentPhrase(period, range.from, range.to)}
            </h2>
            <p>
              {before && before.total !== totalCents ? (
                <span className={totalCents > before.total ? "exp-change up" : "exp-change down"}>
                  {totalCents > before.total ? "▲" : "▼"} {money(Math.abs(totalCents - before.total))} {totalCents > before.total ? "more" : "less"} than {comparePhrase(period)}
                </span>
              ) : before ? (
                <span>Same as {comparePhrase(period)}</span>
              ) : null}
              <span>{money(Math.round(totalCents / Math.max(spanDays, 1)))} a day</span>
              <span>
                {filtered.length} {filtered.length === 1 ? "expense" : "expenses"}
              </span>
            </p>
            {payment ? (
              <p className="slice-active">
                <span>
                  Paid by · <PaymentLabel name={paymentLabelForKey(entries, payment)} />
                </span>
                <button type="button" className="text-btn" onClick={() => setPayment(null)}>
                  Clear
                </button>
              </p>
            ) : null}
          </section>

          {filtered.length === 0 && paid.length === 0 ? (
            <p className="empty">{payment ? "Nothing paid this way in this period. Clear the payment filter or widen the period." : "No expenses in this period. Try a wider period."}</p>
          ) : (
            <>
              <section className="story-panel exp-types">
                <h2>Where it went</h2>
                <ul>
                  {visibleTypes.map((row) => {
                    const open = openType === row.name;
                    return (
                      <li key={row.name} className={open ? "open" : undefined}>
                        <button type="button" className="exp-type" aria-expanded={open} onClick={() => setOpenType(open ? null : row.name)}>
                          <span className="exp-type-name">
                            <CategoryLabel name={row.name} />
                          </span>
                          <span className="exp-type-figures">
                            <i>{Math.round(row.share * 100)}%</i>
                            <b>{money(row.totalCents)}</b>
                            <Change now={row.totalCents} before={before ? (before.byType.get(row.name) ?? 0) : undefined} />
                          </span>
                          <span className="bar-track">
                            <i style={{ width: `${row.share * 100}%` }} />
                          </span>
                        </button>
                        {open ? <Lines lines={filtered.filter((entry) => entry.categoryName === row.name).sort(newest)} /> : null}
                      </li>
                    );
                  })}
                  {hiddenTypes > 0 ? (
                    <li>
                      <button type="button" className="exp-type exp-type-rest" onClick={() => setShowAllTypes(true)}>
                        <span className="exp-type-name">
                          Other {hiddenTypes} types <Icon name="next" />
                        </span>
                        <span className="exp-type-figures">
                          <b>{money(hiddenCents)}</b>
                        </span>
                      </button>
                    </li>
                  ) : null}
                </ul>
                {showAllTypes && byType.length > TOP_TYPES + 1 ? (
                  <button type="button" className="text-btn exp-lines-more" onClick={() => setShowAllTypes(false)}>
                    Show top {TOP_TYPES} only
                  </button>
                ) : null}
              </section>

              {spanDays > 7 ? (
                <SpendLine grain={grain} rows={lineRows} picked={chartKey} onPick={setChartKey} />
              ) : (
                <MoneyTrend key={`${period}-${grain}`} grain={grain} rows={trend} tone="out" picked={chartKey} onPick={setChartKey} />
              )}
              {chartKey ? (
                <section className="story-panel">
                  <h2>
                    {grain === "day" ? formatDateLong(chartKey) : chartKey} · {money(chartLines.reduce((sum, entry) => sum + entry.amountCents, 0))}
                  </h2>
                  <Lines key={chartKey} lines={chartLines} />
                  <button type="button" className="text-btn exp-lines-more" onClick={() => setChartKey(null)}>
                    Close
                  </button>
                </section>
              ) : null}

              <details className="story-panel exp-more">
                <summary>
                  <span>More details</span>
                  <small>Payment methods · largest expenses · weekdays</small>
                </summary>

                <h3>By payment</h3>
                <p className="story-lede">Tap one to see only what was paid that way.</p>
                <ul className="story-bars tone-out">
                  {byPayment.map((row) => (
                    <li key={row.name}>
                      <button type="button" className={`slice-bar ${row.key && payment === row.key ? "on" : ""}`} onClick={() => row.key && setPayment((current) => (current === row.key ? null : row.key))}>
                        <div className="bar-label">
                          <PaymentLabel name={row.name} />
                          <b>
                            <i>{Math.round(row.share * 100)}%</i>
                            {money(row.totalCents)}
                          </b>
                        </div>
                        <div className="bar-track">
                          <i style={{ width: `${row.share * 100}%` }} />
                        </div>
                      </button>
                    </li>
                  ))}
                </ul>

                <h3>Largest expenses</h3>
                <ul className="exp-lines">
                  {largest.map((entry) => (
                    <li key={entry.id}>
                      <time dateTime={entry.spentOn}>{formatDateShort(entry.spentOn)}</time>
                      <span>
                        <CategoryLabel name={entry.categoryName} />
                        {entry.note.trim() ? ` · ${entry.note}` : ""}
                      </span>
                      <b className="amount-out">{money(entry.amountCents)}</b>
                      <Link className="text-btn" to={entryHref("expense", entry.id)}>
                        Open
                      </Link>
                    </li>
                  ))}
                </ul>

                <h3>Weekdays</h3>
                <div className="weekday-bars" role="img" aria-label="Spend by weekday">
                  {byWeekday.map((row) => (
                    <div className="weekday-col" key={row.name}>
                      <div className="weekday-track">
                        <i style={{ height: `${Math.max(row.totalCents > 0 ? 8 : 0, (row.totalCents / weekdayPeak) * 100)}%` }} />
                      </div>
                      <span>{row.name}</span>
                      <b>{row.totalCents ? money(row.totalCents) : "—"}</b>
                    </div>
                  ))}
                </div>
              </details>
              <EnteredBy lines={paid} />
            </>
          )}
        </>
      ) : null}
    </div>
  );
}

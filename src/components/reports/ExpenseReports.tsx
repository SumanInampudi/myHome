import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../../api";
import { entryHref } from "../../entryLinks";
import { formatDateLong, formatDateShort, matchesExpenseSearch, money, todayISO } from "../../format";
import type { Expense } from "../../types";
import { Banner, Boot, Button, Icon } from "../ui";
import { CategoryLabel, PaymentLabel } from "../NamedLabel";
import { useLoad } from "../../useLoad";
import { Constellation } from "./Constellation";
import { MoneyTrend } from "./MoneyTrend";
import { periodBounds, type PeriodId } from "./PeriodPicker";
import {
  buildTrend,
  buildTrendSeries,
  chooseTrendGrain,
  groupSums,
  inclusiveDays,
  previousPeriodBounds,
  previousPeriodLabel,
  trendBucket,
  weekdayTotals,
} from "./reportMath";
import { SpendLine } from "./SpendLine";

type ExpensePage = { entries: Expense[] };

type Slice = {
  category: string | null;
  payment: string | null;
};

function paymentKey(entry: Expense): string {
  return entry.paymentMethodId ?? "unset";
}

function paymentLabelForKey(entries: Expense[], key: string): string {
  if (key === "unset") return "Not set";
  const match = entries.find((entry) => paymentKey(entry) === key);
  return match?.paymentMethodName || "Not set";
}

export function ExpenseReports({ period, from, to }: { period: PeriodId; from: string; to: string }) {
  const { data, error, loading, reload } = useLoad(() => api<ExpensePage>("/api/expenses"));
  const [slice, setSlice] = useState<Slice>({ category: null, payment: null });
  const [showAllTypes, setShowAllTypes] = useState(false);
  const [query, setQuery] = useState("");
  const [focusDay, setFocusDay] = useState<string | null>(null);
  const [chartKey, setChartKey] = useState<string | null>(null);

  useEffect(() => {
    setFocusDay(null);
    setChartKey(null);
  }, [period, from, to]);

  const range = useMemo(() => periodBounds(period, from, to), [period, from, to]);
  const entries = data?.entries ?? [];
  const searching = query.trim().length > 0;

  const inPeriod = useMemo(() => {
    return entries.filter((entry) => {
      if (range.from && entry.spentOn < range.from) return false;
      if (range.to && entry.spentOn > range.to) return false;
      return true;
    });
  }, [entries, range.from, range.to]);

  const filtered = useMemo(() => {
    return inPeriod.filter((entry) => {
      if (!matchesExpenseSearch(query, entry)) return false;
      if (slice.category && entry.categoryName !== slice.category) return false;
      if (slice.payment && paymentKey(entry) !== slice.payment) return false;
      return true;
    });
  }, [inPeriod, query, slice]);

  const totalCents = filtered.reduce((sum, entry) => sum + entry.amountCents, 0);
  const dated = useMemo(
    () => filtered.map((entry) => ({ date: entry.spentOn, amountCents: entry.amountCents })),
    [filtered],
  );

  const byCategory = useMemo(() => {
    const map = new Map<string, number>();
    for (const entry of filtered) {
      map.set(entry.categoryName, (map.get(entry.categoryName) ?? 0) + entry.amountCents);
    }
    return groupSums([...map.entries()].map(([name, totalCents]) => ({ name, totalCents })));
  }, [filtered]);

  const byPayment = useMemo(() => {
    const map = new Map<string, { label: string; totalCents: number }>();
    for (const entry of filtered) {
      const key = paymentKey(entry);
      const current = map.get(key) ?? { label: entry.paymentMethodName || "Not set", totalCents: 0 };
      current.totalCents += entry.amountCents;
      map.set(key, current);
    }
    return groupSums([...map.values()].map((row) => ({ name: row.label, totalCents: row.totalCents }))).map((row) => {
      const key = [...map.entries()].find(([, value]) => value.label === row.name)?.[0] ?? null;
      return { ...row, key };
    });
  }, [filtered]);

  const grain = useMemo(
    () => chooseTrendGrain(period, dated.map((row) => row.date), range.from, range.to),
    [period, dated, range.from, range.to],
  );
  const trend = useMemo(() => buildTrend(dated, grain, range.from, range.to), [dated, grain, range.from, range.to]);
  const lineRows = useMemo(() => buildTrendSeries(dated, grain, range.from, range.to), [dated, grain, range.from, range.to]);
  const spanDays = useMemo(() => {
    if (range.from && range.to) return inclusiveDays(range.from, range.to);
    const dates = dated.map((row) => row.date).sort();
    if (dates.length === 0) return 1;
    return inclusiveDays(dates[0], todayISO());
  }, [dated, range.from, range.to]);
  const useLine = spanDays > 7;
  const previous = useMemo(() => previousPeriodBounds(period, range.from, range.to), [period, range.from, range.to]);
  const previousCents = useMemo(() => {
    if (!previous) return null;
    return entries.reduce((sum, entry) => {
      if (entry.spentOn < previous.from || entry.spentOn > previous.to) return sum;
      if (!matchesExpenseSearch(query, entry)) return sum;
      if (slice.category && entry.categoryName !== slice.category) return sum;
      if (slice.payment && paymentKey(entry) !== slice.payment) return sum;
      return sum + entry.amountCents;
    }, 0);
  }, [entries, previous, query, slice.category, slice.payment]);
  const biggestDay = useMemo(() => {
    const totals = new Map<string, number>();
    for (const entry of filtered) totals.set(entry.spentOn, (totals.get(entry.spentOn) ?? 0) + entry.amountCents);
    let best: { day: string; totalCents: number } | null = null;
    for (const [day, total] of totals) {
      if (!best || total > best.totalCents || (total === best.totalCents && day > best.day)) best = { day, totalCents: total };
    }
    return best;
  }, [filtered]);
  const largest = useMemo(() => {
    return [...filtered]
      .sort((a, b) => b.amountCents - a.amountCents || b.spentOn.localeCompare(a.spentOn) || a.note.localeCompare(b.note))
      .slice(0, 3);
  }, [filtered]);
  const byWeekday = useMemo(() => weekdayTotals(dated), [dated]);

  const dayTypes = useMemo(() => {
    const map = new Map<string, { day: string; name: string; totalCents: number }>();
    for (const entry of filtered) {
      const key = `${entry.spentOn}\0${entry.categoryName}`;
      const current = map.get(key) ?? { day: entry.spentOn, name: entry.categoryName, totalCents: 0 };
      current.totalCents += entry.amountCents;
      map.set(key, current);
    }
    return [...map.values()];
  }, [filtered]);

  const weekdayPeak = Math.max(...byWeekday.map((row) => row.totalCents), 1);
  const hasSlice = slice.category != null || slice.payment != null;
  const showLines = searching || Boolean(slice.category) || Boolean(focusDay) || Boolean(chartKey);
  const slicedLines = useMemo(() => {
    if (!showLines) return [];
    return [...filtered]
      .filter((entry) => {
        if (focusDay && entry.spentOn !== focusDay) return false;
        if (chartKey && trendBucket(entry.spentOn, grain) !== chartKey) return false;
        return true;
      })
      .sort((a, b) => b.spentOn.localeCompare(a.spentOn) || b.amountCents - a.amountCents || a.note.localeCompare(b.note));
  }, [chartKey, filtered, focusDay, grain, showLines]);

  function toggleCategory(name: string) {
    setSlice((current) => ({ ...current, category: current.category === name ? null : name }));
  }

  function togglePayment(key: string | null) {
    if (!key) return;
    setSlice((current) => ({ ...current, payment: current.payment === key ? null : key }));
  }

  return (
    <div className="expense-reports">
      {loading && !data ? <Boot inline label="Loading expenses…" /> : null}
      {error ? (
        <>
          <Banner tone="error">{error}</Banner>
          <Button onClick={() => void reload()}><Icon name="refresh" /> Try again</Button>
        </>
      ) : null}

      {data ? (
        <>
          <label className="ledger-search">
            <Icon name="search" />
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search note, type, pay, person, date, amount…"
              aria-label="Search expenses"
            />
            {searching ? (
              <button type="button" className="text-btn" onClick={() => setQuery("")}>
                Clear
              </button>
            ) : null}
          </label>

          <section className="spend-cards" aria-label="Expense summary">
            <article className={`spend-card${totalCents > 0 ? " down" : ""}`}>
              <span>Spent</span>
              <strong>{money(totalCents)}</strong>
              <small>
                {filtered.length} {filtered.length === 1 ? "line" : "lines"}
                {inPeriod.length !== filtered.length ? ` · from ${inPeriod.length}` : ""}
              </small>
            </article>
            <article className="spend-card">
              <span>Vs {previous ? previousPeriodLabel(period) : "all time"}</span>
              <strong className={previousCents != null && totalCents > previousCents ? "down" : previousCents != null && totalCents < previousCents ? "in" : ""}>
                {previousCents == null
                  ? money(totalCents)
                  : totalCents === previousCents
                    ? "Same"
                    : money(Math.abs(totalCents - previousCents))}
              </strong>
              <small>
                {previousCents == null
                  ? "No earlier period to compare"
                  : totalCents === previousCents
                    ? `Same as ${previousPeriodLabel(period)}`
                    : totalCents > previousCents
                      ? `More than ${previousPeriodLabel(period)}`
                      : `Less than ${previousPeriodLabel(period)}`}
              </small>
            </article>
            <article className="spend-card">
              <span>Daily average</span>
              <strong>{money(Math.round(totalCents / Math.max(spanDays, 1)))}</strong>
              <small>
                Across {spanDays} {spanDays === 1 ? "day" : "days"}
              </small>
            </article>
            {biggestDay ? (
              <button
                type="button"
                className={`spend-card spend-card-btn${focusDay === biggestDay.day ? " on" : ""}`}
                onClick={() => {
                  setChartKey(null);
                  setFocusDay((current) => (current === biggestDay.day ? null : biggestDay.day));
                }}
              >
                <span>Biggest day</span>
                <strong>{money(biggestDay.totalCents)}</strong>
                <small>{formatDateShort(biggestDay.day)} · tap for lines</small>
              </button>
            ) : (
              <article className="spend-card">
                <span>Biggest day</span>
                <strong>—</strong>
                <small>No spend in this slice</small>
              </article>
            )}
          </section>

          {hasSlice || searching || focusDay || chartKey ? (
            <p className="slice-active" aria-label="Active slices">
              {searching ? <span>Search · {query.trim()}</span> : null}
              {slice.category ? (
                <span>
                  Type · <CategoryLabel name={slice.category} />
                </span>
              ) : null}
              {slice.payment ? (
                <span>
                  Pay · <PaymentLabel name={paymentLabelForKey(entries, slice.payment)} />
                </span>
              ) : null}
              {focusDay ? <span>Day · {formatDateShort(focusDay)}</span> : null}
              {chartKey ? <span>Chart · {grain === "day" ? formatDateShort(chartKey) : chartKey}</span> : null}
              <button
                type="button"
                className="text-btn"
                onClick={() => {
                  setSlice({ category: null, payment: null });
                  setQuery("");
                  setFocusDay(null);
                  setChartKey(null);
                }}
              >
                Clear
              </button>
            </p>
          ) : null}

          {filtered.length === 0 ? (
            <p className="empty">
              {searching
                ? `No expenses match “${query.trim()}” in this period. Try another word or widen the period.`
                : "No expenses in this slice. Widen the period or clear a filter."}
            </p>
          ) : (
            <>
              {useLine ? (
                <SpendLine grain={grain} rows={lineRows} picked={chartKey} onPick={(key) => {
                  setFocusDay(null);
                  setChartKey(key);
                }} />
              ) : (
                <MoneyTrend
                  key={`${period}-${grain}`}
                  grain={grain}
                  rows={trend}
                  tone="out"
                  picked={chartKey}
                  onPick={(key) => {
                    setFocusDay(null);
                    setChartKey(key);
                  }}
                />
              )}

              <section className="settle-log story-panel">
                <h2>Largest expenses</h2>
                <p className="story-lede">The biggest lines in this slice.</p>
                <ul>
                  {largest.map((entry) => (
                    <li key={entry.id}>
                      <time dateTime={entry.spentOn}>{formatDateLong(entry.spentOn)}</time>
                      <span>
                        <span className="line-type">
                          <CategoryLabel name={entry.categoryName} />
                        </span>
                        {entry.note.trim() ? <i>{entry.note}</i> : null}
                      </span>
                      <b className="amount-out">{money(entry.amountCents)}</b>
                      <Link className="text-btn" to={entryHref("expense", entry.id)}>
                        Open
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>

              <div className="story-grid">
                <section className="story-panel">
                  <h2>By type</h2>
                  <p className="story-lede">Tap a bar to keep only that expense type.</p>
                  <ul className="story-bars tone-out">
                    {(showAllTypes ? byCategory : byCategory.slice(0, 5)).map((row) => (
                      <li key={row.name}>
                        <button
                          type="button"
                          className={`slice-bar ${slice.category === row.name ? "on" : ""}`}
                          onClick={() => toggleCategory(row.name)}
                        >
                          <div className="bar-label">
                            <CategoryLabel name={row.name} />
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
                  {byCategory.length > 5 ? (
                    <Button size="small" className="slice-more" onClick={() => setShowAllTypes((open) => !open)}>
                      {showAllTypes ? "Show less" : `More · ${byCategory.length - 5}`}
                    </Button>
                  ) : null}
                </section>

                <section className="story-panel">
                  <h2>By payment</h2>
                  <p className="story-lede">Tap a payment method to slice.</p>
                  <ul className="story-bars tone-out">
                    {byPayment.map((row) => (
                      <li key={row.name}>
                        <button
                          type="button"
                          className={`slice-bar ${row.key && slice.payment === row.key ? "on" : ""}`}
                          onClick={() => togglePayment(row.key)}
                        >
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
                  <div className="pay-mix" aria-hidden="true">
                    {byPayment.map((row) => (
                      <i key={row.name} className="pay-custom" style={{ flex: Math.max(row.totalCents, 1) }} title={row.name} />
                    ))}
                  </div>
                </section>
              </div>

              {showLines ? (
                <section className="settle-log story-panel">
                  <h2>{slice.category ? `${slice.category} lines` : "Matching expenses"}</h2>
                  <p className="story-lede">
                    {slicedLines.length} {slicedLines.length === 1 ? "expense" : "expenses"}
                    {searching ? ` matching “${query.trim()}”` : " in this period"}
                    {slice.payment ? ` · ${paymentLabelForKey(entries, slice.payment)}` : ""}.
                  </p>
                  {slicedLines.length === 0 ? (
                    <p className="empty">No expenses match this search.</p>
                  ) : (
                    <ul>
                      {slicedLines.map((entry) => (
                        <li key={entry.id}>
                          <time dateTime={entry.spentOn}>{formatDateLong(entry.spentOn)}</time>
                          <span>
                            <span className="line-type">
                              <CategoryLabel name={entry.categoryName} />
                            </span>
                            {entry.note.trim() ? <i>{entry.note}</i> : null}
                            {entry.paymentMethodName || entry.enteredByName ? (
                              <i>
                                {entry.paymentMethodName ? <PaymentLabel name={entry.paymentMethodName} /> : null}
                                {entry.paymentMethodName && entry.enteredByName ? " · " : null}
                                {entry.enteredByName}
                              </i>
                            ) : null}
                          </span>
                          <b className="amount-out">{money(entry.amountCents)}</b>
                          <Link className="text-btn" to={entryHref("expense", entry.id)}>
                            Open
                          </Link>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              ) : null}

              <section className="story-panel">
                <h2>Weekday pattern</h2>
                <p className="story-lede">Which days of the week burn more cash.</p>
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
              </section>

              <Constellation rows={dayTypes} />
            </>
          )}
        </>
      ) : null}
    </div>
  );
}
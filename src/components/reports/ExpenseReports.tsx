import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../../api";
import { entryHref } from "../../entryLinks";
import { formatDateLong, matchesExpenseSearch, money } from "../../format";
import type { Expense } from "../../types";
import { Banner, Boot, Button, Icon } from "../ui";
import { CategoryLabel, PaymentLabel } from "../NamedLabel";
import { useLoad } from "../../useLoad";
import { Constellation } from "./Constellation";
import { MoneyTrend } from "./MoneyTrend";
import { periodBounds, type PeriodId } from "./PeriodPicker";
import { buildTrend, chooseTrendGrain, groupSums, weekdayTotals } from "./reportMath";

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
  const showLines = searching || Boolean(slice.category);
  const slicedLines = useMemo(() => {
    if (!showLines) return [];
    return [...filtered].sort(
      (a, b) => b.spentOn.localeCompare(a.spentOn) || b.amountCents - a.amountCents || a.note.localeCompare(b.note),
    );
  }, [filtered, showLines]);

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
          <Button onClick={() => void reload()}>Try again</Button>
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

          <section className={`story-hero ${totalCents > 0 ? "down" : ""}`}>
            <p className="story-kicker">Expense slice</p>
            <strong>{money(totalCents)}</strong>
            <p>
              {filtered.length} {filtered.length === 1 ? "line" : "lines"}
              {inPeriod.length !== filtered.length ? ` · from ${inPeriod.length} in period` : ""}
              {searching ? " · search on" : ""}
            </p>
            {hasSlice || searching ? (
              <p className="slice-active" aria-label="Active slices">
                {searching ? <span>Search · {query.trim()}</span> : null}
                {searching && hasSlice ? <span aria-hidden="true">·</span> : null}
                {slice.category ? (
                  <span>
                    Type · <CategoryLabel name={slice.category} />
                  </span>
                ) : null}
                {slice.category && slice.payment ? <span aria-hidden="true">·</span> : null}
                {slice.payment ? (
                  <span>
                    Pay · <PaymentLabel name={paymentLabelForKey(entries, slice.payment)} />
                  </span>
                ) : null}
                <button
                  type="button"
                  className="text-btn"
                  onClick={() => {
                    setSlice({ category: null, payment: null });
                    setQuery("");
                  }}
                >
                  Clear
                </button>
              </p>
            ) : null}
          </section>

          {filtered.length === 0 ? (
            <p className="empty">
              {searching
                ? `No expenses match “${query.trim()}” in this period. Try another word or widen the period.`
                : "No expenses in this slice. Widen the period or clear a filter."}
            </p>
          ) : (
            <>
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

              <MoneyTrend key={`${period}-${grain}`} grain={grain} rows={trend} tone="out" />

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
import { useMemo, useState } from "react";
import { api } from "../../api";
import { money } from "../../format";
import type { Expense, TaxTag } from "../../types";
import { TAX_TAG_LABELS } from "../../visuals";
import { Banner, Boot, Button } from "../ui";
import { useLoad } from "../../useLoad";
import { Constellation } from "./Constellation";
import { MoneyTrend } from "./MoneyTrend";
import { periodBounds, type PeriodId } from "./PeriodPicker";
import { buildTrend, chooseTrendGrain, groupSums, weekdayTotals } from "./reportMath";

type ExpensePage = { entries: Expense[] };

type Slice = {
  category: string | null;
  payment: TaxTag | "unset" | null;
};

function paymentLabel(tag: TaxTag | "unset" | null): string {
  if (tag === "unset" || tag === null) return "Not set";
  return TAX_TAG_LABELS[tag];
}

function paymentKey(tag: TaxTag | null): TaxTag | "unset" {
  return tag ?? "unset";
}

export function ExpenseReports({ period, from, to }: { period: PeriodId; from: string; to: string }) {
  const { data, error, loading, reload } = useLoad(() => api<ExpensePage>("/api/expenses"));
  const [slice, setSlice] = useState<Slice>({ category: null, payment: null });
  const [showAllTypes, setShowAllTypes] = useState(false);

  const range = useMemo(() => periodBounds(period, from, to), [period, from, to]);

  const inPeriod = useMemo(() => {
    const entries = data?.entries ?? [];
    return entries.filter((entry) => {
      if (range.from && entry.spentOn < range.from) return false;
      if (range.to && entry.spentOn > range.to) return false;
      return true;
    });
  }, [data?.entries, range.from, range.to]);

  const filtered = useMemo(() => {
    return inPeriod.filter((entry) => {
      if (slice.category && entry.categoryName !== slice.category) return false;
      if (slice.payment) {
        const key = paymentKey(entry.taxTag);
        if (key !== slice.payment) return false;
      }
      return true;
    });
  }, [inPeriod, slice]);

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
    const map = new Map<TaxTag | "unset", number>();
    for (const entry of filtered) {
      const key = paymentKey(entry.taxTag);
      map.set(key, (map.get(key) ?? 0) + entry.amountCents);
    }
    return groupSums(
      [...map.entries()].map(([name, totalCents]) => ({
        name: paymentLabel(name),
        totalCents,
      })),
    ).map((row) => {
      const key =
        (Object.entries(TAX_TAG_LABELS).find(([, label]) => label === row.name)?.[0] as TaxTag | undefined) ??
        (row.name === "Not set" ? "unset" : null);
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

  function toggleCategory(name: string) {
    setSlice((current) => ({ ...current, category: current.category === name ? null : name }));
  }

  function togglePayment(key: TaxTag | "unset" | null) {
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
          <section className={`story-hero ${totalCents > 0 ? "down" : ""}`}>
            <p className="story-kicker">Expense slice</p>
            <strong>{money(totalCents)}</strong>
            <p>
              {filtered.length} {filtered.length === 1 ? "line" : "lines"}
              {inPeriod.length !== filtered.length ? ` · from ${inPeriod.length} in period` : ""}
            </p>
            {hasSlice ? (
              <p className="slice-active" aria-label="Active slices">
                {slice.category ? <span>Type · {slice.category}</span> : null}
                {slice.category && slice.payment ? <span aria-hidden="true">·</span> : null}
                {slice.payment ? <span>Pay · {paymentLabel(slice.payment)}</span> : null}
                <button type="button" className="text-btn" onClick={() => setSlice({ category: null, payment: null })}>
                  Clear
                </button>
              </p>
            ) : null}
          </section>

          {filtered.length === 0 ? (
            <p className="empty">No expenses in this slice. Widen the period or clear a filter.</p>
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
                            <span>{row.name}</span>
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
                  <p className="story-lede">Cash, UPI, or bank — tap to slice.</p>
                  <ul className="story-bars tone-out">
                    {byPayment.map((row) => (
                      <li key={row.name}>
                        <button
                          type="button"
                          className={`slice-bar ${row.key && slice.payment === row.key ? "on" : ""}`}
                          onClick={() => togglePayment(row.key)}
                        >
                          <div className="bar-label">
                            <span>{row.name}</span>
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
                      <i key={row.name} className={`pay-${row.key ?? "unset"}`} style={{ flex: Math.max(row.totalCents, 1) }} title={row.name} />
                    ))}
                  </div>
                </section>
              </div>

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

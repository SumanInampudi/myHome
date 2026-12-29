import { useChartReplay } from "./useChartReplay";
import { useMemo, useState } from "react";
import { api } from "../../api";
import { money } from "../../format";
import type { Revenue } from "../../types";
import { Banner, Boot, Button, Icon } from "../ui";
import { useLoad } from "../../useLoad";
import { Constellation } from "./Constellation";
import { MoneyTrend } from "./MoneyTrend";
import { periodBounds, type PeriodId } from "./PeriodPicker";
import { buildTrend, chooseTrendGrain, groupSums, weekdayTotals } from "./reportMath";

type RevenuePage = { entries: Revenue[] };

function booksQuery(from?: string, to?: string): string {
  const query = new URLSearchParams({ lite: "1" });
  if (from) query.set("from", from);
  if (to) query.set("to", to);
  return `?${query}`;
}

export function RevenueReports({ period, from, to }: { period: PeriodId; from: string; to: string }) {
  const range = useMemo(() => periodBounds(period, from, to), [period, from, to]);
  const { data, error, loading, reload } = useLoad(
    () => api<RevenuePage>(`/api/revenues${booksQuery(range.from, range.to)}`),
    `${range.from ?? ""}-${range.to ?? ""}`,
  );
  const [component, setComponent] = useState<string | null>(null);
  const [showAllComponents, setShowAllComponents] = useState(false);


  const inPeriod = useMemo(() => {
    const entries = data?.entries ?? [];
    return entries.filter((entry) => {
      if (range.from && entry.receivedOn < range.from) return false;
      if (range.to && entry.receivedOn > range.to) return false;
      return true;
    });
  }, [data?.entries, range.from, range.to]);

  const filtered = useMemo(() => {
    if (!component) return inPeriod;
    return inPeriod.filter((entry) => entry.componentName === component);
  }, [inPeriod, component]);

  const totalCents = filtered.reduce((sum, entry) => sum + entry.amountCents, 0);
  const dated = useMemo(
    () => filtered.map((entry) => ({ date: entry.receivedOn, amountCents: entry.amountCents })),
    [filtered],
  );

  const byComponent = useMemo(() => {
    const map = new Map<string, number>();
    for (const entry of filtered) {
      map.set(entry.componentName, (map.get(entry.componentName) ?? 0) + entry.amountCents);
    }
    return groupSums([...map.entries()].map(([name, totalCents]) => ({ name, totalCents })));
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
      const key = `${entry.receivedOn}\0${entry.componentName}`;
      const current = map.get(key) ?? { day: entry.receivedOn, name: entry.componentName, totalCents: 0 };
      current.totalCents += entry.amountCents;
      map.set(key, current);
    }
    return [...map.values()];
  }, [filtered]);

  const weekdayPeak = Math.max(...byWeekday.map((row) => row.totalCents), 1);

  function toggleComponent(name: string) {
    setComponent((current) => (current === name ? null : name));
  }

  const replay = useChartReplay(`${period}-${from}-${to}`);

  return (
    <div className="revenue-reports" ref={replay}>
      {loading && !data ? <Boot inline label="Loading revenue…" /> : null}
      {error ? (
        <>
          <Banner tone="error">{error}</Banner>
          <Button onClick={() => void reload()}><Icon name="refresh" /> Try again</Button>
        </>
      ) : null}

      {data ? (
        <>
          <section className="story-hero">
            <p className="story-kicker">Revenue slice</p>
            <strong>{money(totalCents)}</strong>
            <p>
              {filtered.length} {filtered.length === 1 ? "line" : "lines"}
              {inPeriod.length !== filtered.length ? ` · from ${inPeriod.length} in period` : ""}
            </p>
            {component ? (
              <p className="slice-active" aria-label="Active slices">
                <span>Component · {component}</span>
                <button type="button" className="text-btn" onClick={() => setComponent(null)}>
                  Clear
                </button>
              </p>
            ) : null}
          </section>

          {filtered.length === 0 ? (
            <p className="empty">No revenue in this slice. Widen the period or clear the filter.</p>
          ) : (
            <>
              <section className="story-panel">
                <h2>By component</h2>
                <p className="story-lede">Tap a bar to keep only that revenue component.</p>
                <ul className="story-bars tone-in">
                  {(showAllComponents ? byComponent : byComponent.slice(0, 5)).map((row) => (
                    <li key={row.name}>
                      <button
                        type="button"
                        className={`slice-bar ${component === row.name ? "on" : ""}`}
                        onClick={() => toggleComponent(row.name)}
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
                {byComponent.length > 5 ? (
                  <Button size="small" className="slice-more" onClick={() => setShowAllComponents((open) => !open)}>
                    {showAllComponents ? "Show less" : `More · ${byComponent.length - 5}`}
                  </Button>
                ) : null}
              </section>

              <MoneyTrend key={`${period}-${grain}`} grain={grain} rows={trend} tone="in" />

              <section className="story-panel">
                <h2>Weekday pattern</h2>
                <p className="story-lede">Which days of the week bring more in.</p>
                <div className="weekday-bars tone-in" role="img" aria-label="Revenue by weekday">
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

              <Constellation
                rows={dayTypes}
                title="Component constellation"
                lede="Circle size is revenue · lines join components received on the same day"
              />
            </>
          )}
        </>
      ) : null}
    </div>
  );
}

import { money } from "../../format";
import { trendTitle, type TrendGrain } from "./reportMath";

export function MoneyTrend({
  grain,
  rows,
  tone = "out",
}: {
  grain: TrendGrain;
  rows: { key: string; label: string; totalCents: number }[];
  tone?: "in" | "out";
}) {
  const peak = Math.max(...rows.map((row) => row.totalCents), 1);
  const copy = trendTitle(grain);
  return (
    <section className="story-panel">
      <h2>{copy.heading}</h2>
      <p className="story-lede">{copy.lede}</p>
      {rows.length === 0 ? (
        <p className="empty">Not enough points to chart yet.</p>
      ) : (
        <div className="story-trend story-turn" key={grain} role="img" aria-label={copy.heading}>
          {rows.map((row) => (
            <div className="story-trend-col" key={row.key}>
              <div className="story-trend-bars">
                <i
                  className={tone}
                  style={{ height: `${Math.max(row.totalCents > 0 ? 6 : 0, (row.totalCents / peak) * 100)}%` }}
                  title={money(row.totalCents)}
                />
              </div>
              <span>{row.label}</span>
              <b className={tone === "out" ? "down" : "in"}>{money(row.totalCents)}</b>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

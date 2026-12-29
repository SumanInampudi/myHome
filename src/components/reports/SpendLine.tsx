import { money } from "../../format";
import { trendTitle, type TrendGrain } from "./reportMath";

const WIDTH = 320;
const HEIGHT = 168;
const PAD_X = 16;
const PAD_TOP = 18;
const PAD_BOTTOM = 28;

export function SpendLine({
  grain,
  rows,
  picked,
  onPick,
}: {
  grain: TrendGrain;
  rows: { key: string; label: string; totalCents: number }[];
  picked: string | null;
  onPick: (key: string | null) => void;
}) {
  const copy = trendTitle(grain);
  const peak = Math.max(...rows.map((row) => row.totalCents), 1);
  const peakKey = rows.reduce((best, row) => (row.totalCents > best.totalCents ? row : best), rows[0] ?? { key: "", label: "", totalCents: 0 }).key;
  const innerW = WIDTH - PAD_X * 2;
  const innerH = HEIGHT - PAD_TOP - PAD_BOTTOM;
  const step = rows.length <= 1 ? innerW : innerW / (rows.length - 1);
  const tapRadius = Math.max(6, Math.min(14, step / 2));
  const points = rows.map((row, index) => {
    const x = rows.length === 1 ? WIDTH / 2 : PAD_X + (index / (rows.length - 1)) * innerW;
    const y = PAD_TOP + innerH - (row.totalCents / peak) * innerH;
    return { ...row, x, y };
  });
  const path = points.map((point, index) => `${index === 0 ? "M" : "L"}${point.x.toFixed(1)} ${point.y.toFixed(1)}`).join(" ");
  const labelIndexes = new Set<number>();
  if (points.length <= 7) {
    points.forEach((_, index) => labelIndexes.add(index));
  } else if (points.length > 0) {
    labelIndexes.add(0);
    labelIndexes.add(points.length - 1);
    const peakIndex = points.findIndex((point) => point.key === peakKey);
    if (peakIndex > 1 && peakIndex < points.length - 2) labelIndexes.add(peakIndex);
  }
  const active = points.find((point) => point.key === picked) ?? null;

  return (
    <section className="story-panel spend-line">
      <h2>{copy.heading}</h2>
      <p className="story-lede">Tap a point to see that {grain === "day" ? "day" : grain === "month" ? "month" : "year"}.</p>
      {points.length === 0 ? (
        <p className="empty">Not enough points to chart yet.</p>
      ) : (
        <>
          <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} role="img" aria-label="Expense spend over time">
            <path className="spend-line-path" d={path} pathLength={1} />
            {points.map((point) => {
              const on = point.key === picked;
              const peakPoint = point.key === peakKey && point.totalCents > 0;
              return (
                <g key={point.key}>
                  <circle
                    className="spend-line-tap"
                    cx={point.x}
                    cy={point.y}
                    r={tapRadius}
                    onClick={() => onPick(on ? null : point.key)}
                  >
                    <title>{`${point.label} ${money(point.totalCents)}`}</title>
                  </circle>
                  <circle
                    className={`spend-line-hit${on ? " on" : ""}${peakPoint ? " peak" : ""}`}
                    cx={point.x}
                    cy={point.y}
                    r={on || peakPoint ? 5.5 : 3.5}
                    pointerEvents="none"
                  />
                  {labelIndexes.has(points.indexOf(point)) ? (
                    <text
                      x={point.x}
                      y={HEIGHT - 8}
                      textAnchor={point.key === points[0]?.key ? "start" : point.key === points[points.length - 1]?.key ? "end" : "middle"}
                    >
                      {point.label}
                    </text>
                  ) : null}
                </g>
              );
            })}
          </svg>
          <p className="spend-line-readout" aria-live="polite">
            {active ? (
              <>
                <b>{active.label}</b>
                <span className="spend-line-amount">{money(active.totalCents)}</span>
                <button type="button" className="text-btn" onClick={() => onPick(null)}>
                  Clear
                </button>
              </>
            ) : (
              <span>Highest point is marked. Tap it or any other point.</span>
            )}
          </p>
        </>
      )}
    </section>
  );
}

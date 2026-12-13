import { Link } from "react-router-dom";
import leaf from "../../brand/archive/logo-icon.svg";
import { api } from "../api";
import { Banner, Boot, Button, useTitle } from "../components/ui";
import { money } from "../format";
import type { Summary } from "../types";
import { useLoad } from "../useLoad";

const RING = 2 * Math.PI * 88;

function clamp01(value: number) {
  return Math.min(1, Math.max(0, value));
}

export function Dashboard() {
  const { data, error, loading, reload } = useLoad(() => api<Summary>("/api/summary"));
  useTitle("Overview · EvLeaf");

  if (loading) return <Boot inline label="Loading the books…" />;
  if (error || !data) {
    return (
      <div className="page">
        <Banner tone="error">{error || "Could not load the books."}</Banner>
        <Button onClick={() => void reload()}>Try again</Button>
      </div>
    );
  }

  const flow = Math.max(data.revenueCents + data.expensesCents, 1);
  const inRatio = clamp01(data.revenueCents / flow);
  const outRatio = clamp01(data.expensesCents / flow);
  const inLen = inRatio * RING;
  const outLen = outRatio * RING;
  const charge = data.investedCents > 0 ? clamp01(Math.max(data.positionCents, 0) / data.investedCents) : data.positionCents > 0 ? 1 : 0;
  const chargeLen = charge * (2 * Math.PI * 62);
  const bayMax = Math.max(data.investedCents, data.revenueCents, data.expensesCents, 1);
  const down = data.positionCents < 0;
  const month = data.thisMonth;

  return (
    <div className="page overview-page">
      <header className="page-head">
        <h1>Overview</h1>
      </header>
      <section className={down ? "overview-stage down" : "overview-stage"}>
        <div className="charger" aria-hidden="true">
          <svg className="charger-ring" viewBox="0 0 240 240">
            <circle className="charger-track" cx="120" cy="120" r="88" />
            <circle
              className="charger-arc in"
              cx="120"
              cy="120"
              r="88"
              strokeDasharray={`${inLen} ${RING}`}
              transform="rotate(-90 120 120)"
            />
            <circle
              className="charger-arc out"
              cx="120"
              cy="120"
              r="88"
              strokeDasharray={`${outLen} ${RING}`}
              transform={`rotate(${-90 + inRatio * 360} 120 120)`}
            />
            <circle className="charger-inner-track" cx="120" cy="120" r="62" />
            <circle
              className={down ? "charger-charge short" : "charger-charge"}
              cx="120"
              cy="120"
              r="62"
              strokeDasharray={`${chargeLen} ${2 * Math.PI * 62}`}
              transform="rotate(-90 120 120)"
            />
            <g className="charger-spark">
              <circle cx="120" cy="32" r="4.5" />
            </g>
          </svg>
          <img className={down ? "charger-leaf reverse" : "charger-leaf"} src={leaf} alt="" />
        </div>
        <div className={down ? "pulse down" : "pulse"}>
          <span>Position</span>
          <strong>{money(data.positionCents)}</strong>
          <p>
            {money(data.investedCents)} invested + {money(data.revenueCents)} revenue − {money(data.expensesCents)} expenses
          </p>
          <div className="story-mix live-mix" aria-hidden="true">
            <i className="in" style={{ flex: Math.max(data.revenueCents, 0) || 0.001 }} />
            <i className="out" style={{ flex: Math.max(data.expensesCents, 0) || 0.001 }} />
          </div>
          <p className="mix-caption">
            {Math.round(inRatio * 100)}% in · {Math.round(outRatio * 100)}% out
            {data.investedCents ? ` · ${Math.round(charge * 100)}% of capital still in the station` : ""}
          </p>
          <p className="month-charge">
            This month {money(month.surplusCents)} net · {money(month.revenueCents)} in · {money(month.expensesCents)} out
          </p>
        </div>
      </section>
      <section className="pulse-row pulse-bays">
        <Link to="/books/investments">
          <span>Invested</span>
          <b>{money(data.investedCents)}</b>
          <span className="bay-tank" aria-hidden="true">
            <i style={{ height: `${(data.investedCents / bayMax) * 100}%` }} />
          </span>
        </Link>
        <Link to="/books/revenue">
          <span>Revenue</span>
          <b className="in">{money(data.revenueCents)}</b>
          <span className="bay-tank" aria-hidden="true">
            <i className="in" style={{ height: `${(data.revenueCents / bayMax) * 100}%` }} />
          </span>
        </Link>
        <Link to="/books/expenses">
          <span>Expenses</span>
          <b className="out">{money(data.expensesCents)}</b>
          <span className="bay-tank" aria-hidden="true">
            <i className="out" style={{ height: `${(data.expensesCents / bayMax) * 100}%` }} />
          </span>
        </Link>
      </section>
    </div>
  );
}

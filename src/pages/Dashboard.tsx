import { Link } from "react-router-dom";
import { api } from "../api";
import { Banner, Boot, Button, useTitle } from "../components/ui";
import { money } from "../format";
import type { Summary } from "../types";
import { useLoad } from "../useLoad";

const RING = 2 * Math.PI * 88;
const INNER = 2 * Math.PI * 62;

function clamp01(value: number) {
  return Math.min(1, Math.max(0, value));
}

export function Dashboard() {
  const { data, error, loading, reload } = useLoad(() => api<Summary>("/api/summary"));
  useTitle("Overview · myHome");

  if (loading) return <Boot inline label="Loading the books…" />;
  if (error || !data) {
    return (
      <div className="page">
        <Banner tone="error">{error || "Could not load the books."}</Banner>
        <Button onClick={() => void reload()}>Try again</Button>
      </div>
    );
  }

  const netCents = data.revenueCents - data.expensesCents;
  const flow = Math.max(data.revenueCents + data.expensesCents, 1);
  const inRatio = clamp01(data.revenueCents / flow);
  const outRatio = clamp01(data.expensesCents / flow);
  const inLen = inRatio * RING;
  const outLen = outRatio * RING;
  const savedRatio = data.revenueCents > 0 ? clamp01(Math.max(netCents, 0) / data.revenueCents) : 0;
  const chargeLen = savedRatio * INNER;
  const bayMax = Math.max(data.revenueCents, data.expensesCents, 1);
  const down = netCents < 0;
  const month = data.thisMonth;

  return (
    <div className="page overview-page">
      <header className="page-head">
        <h1>Overview</h1>
      </header>

      <section className={down ? "overview-stage down" : "overview-stage"}>
        <div className="station-dial" aria-hidden="true">
          <div className="dial-face">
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
                strokeDasharray={`${chargeLen} ${INNER}`}
                transform="rotate(-90 120 120)"
              />
              <g className="charger-spark">
                <circle cx="120" cy="32" r="4" />
              </g>
            </svg>
            <div className={down ? "dial-core down" : "dial-core"}>
              <span>Net balance</span>
              <strong>{money(netCents)}</strong>
              <small>{Math.round(savedRatio * 100)}% saved</small>
            </div>
          </div>
          <div className="dial-legend">
            <span className="in">In {Math.round(inRatio * 100)}%</span>
            <span className="out">Out {Math.round(outRatio * 100)}%</span>
          </div>
        </div>

        <div className={down ? "pulse down" : "pulse"}>
          <span>Home books</span>
          <strong title={money(netCents)}>{money(netCents)}</strong>
          <p>
            {money(data.revenueCents)} revenue − {money(data.expensesCents)} expenses
          </p>
          <div className="story-mix live-mix" aria-hidden="true">
            <i className="in" style={{ flex: Math.max(data.revenueCents, 0) || 0.001 }} />
            <i className="out" style={{ flex: Math.max(data.expensesCents, 0) || 0.001 }} />
          </div>
          <p className="mix-caption">
            {Math.round(inRatio * 100)}% in · {Math.round(outRatio * 100)}% out
          </p>
          <p className="month-charge">
            This month {money(month.surplusCents)} net · {money(month.revenueCents)} in · {money(month.expensesCents)}{" "}
            out
          </p>
        </div>
      </section>

      <section className="pulse-row pulse-bays pulse-bays-two">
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

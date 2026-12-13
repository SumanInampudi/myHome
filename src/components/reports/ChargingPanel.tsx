import { money } from "../../format";
import type { ChargingStats } from "../../types";

const weekdayNames = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

export function kwhText(wh: number): string {
  return `${(wh / 1000).toLocaleString("en-IN", { maximumFractionDigits: 1 })} kWh`;
}

export function ChargingPanel({ stats, title = "Charging sessions" }: { stats: ChargingStats; title?: string }) {
  const max = Math.max(...stats.weekdays.map((row) => row.sessions), 1);
  const busiest = [...stats.weekdays].sort((a, b) => b.sessions - a.sessions || b.amountCents - a.amountCents)[0];
  return (
    <section className="panel">
      <div className="panel-head">
        <h2>{title}</h2>
        <span>{stats.sessions} sessions</span>
      </div>
      {stats.sessions === 0 ? (
        <p className="empty">No charging sessions in this period.</p>
      ) : (
        <>
          <div className="ceo-numbers">
            <div>
              <span>Revenue per kWh</span>
              <strong>{stats.perKwhCents == null ? "—" : money(stats.perKwhCents)}</strong>
              <small>
                {money(stats.amountCents)} over {kwhText(stats.energyWh)}
              </small>
            </div>
            <div>
              <span>Average session</span>
              <strong>{kwhText(Math.round(stats.energyWh / stats.sessions))}</strong>
              <small>{Math.round(stats.minutes / stats.sessions)} minutes · {money(Math.round(stats.amountCents / stats.sessions))}</small>
            </div>
            <div>
              <span>Busiest day</span>
              <strong>{busiest && busiest.sessions > 0 ? weekdayNames[busiest.weekday] : "—"}</strong>
              <small>{busiest ? `${busiest.sessions} sessions · ${money(busiest.amountCents)}` : ""}</small>
            </div>
          </div>
          <div className="weekday-bars" role="list" aria-label="Sessions by weekday">
            {stats.weekdays.map((row) => (
              <div key={row.weekday} role="listitem" className="weekday-col" title={`${weekdayNames[row.weekday]}: ${row.sessions} sessions, ${kwhText(row.energyWh)}, ${money(row.amountCents)}`}>
                <span className="weekday-track">
                  <i style={{ height: `${(row.sessions / max) * 100}%` }} />
                </span>
                <b>{row.sessions}</b>
                <span>{weekdayNames[row.weekday]}</span>
              </div>
            ))}
          </div>
          {stats.chargers.length > 1 ? (
            <ul className="mini-list">
              {stats.chargers.map((row) => (
                <li key={row.charger || "none"}>
                  <span>
                    {row.charger || "No charger label"}
                    <small>
                      {row.sessions} sessions · {kwhText(row.energyWh)}
                    </small>
                  </span>
                  <b>{money(row.amountCents)}</b>
                </li>
              ))}
            </ul>
          ) : null}
        </>
      )}
    </section>
  );
}

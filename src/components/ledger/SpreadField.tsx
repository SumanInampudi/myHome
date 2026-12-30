import { addMonths, formatMonthLong, money } from "../../format";
import { MAX_SPREAD_MONTHS, sharesOf, spreadMonthsOf, spreadRange, type SpreadDraft } from "../../spread";

const QUICK = [3, 6, 12];

export function SpreadField({ value, onChange, day, cents }: { value: SpreadDraft; onChange: (next: SpreadDraft) => void; day: string; cents: number | null }) {
  const paid = day.slice(0, 7);
  const from = value.from || paid;
  const months = spreadMonthsOf(value);
  const options = Array.from({ length: 25 }, (_, i) => addMonths(paid, i - 12));
  if (!options.includes(from)) options.push(from);
  options.sort();
  const each = cents != null && months ? sharesOf(cents, months, from)[0].cents : null;

  return (
    <section className="site-card spread-field" aria-label="Spread over months">
      <button type="button" role="switch" className="site-details-toggle spread-toggle" aria-checked={value.on} onClick={() => onChange({ ...value, on: !value.on })}>
        <span>Spread over months</span>
        <i aria-hidden="true" />
      </button>
      {value.on ? (
        <div className="spread-body">
          <div className="spread-quick" role="group" aria-label="Common lengths">
            {QUICK.map((n) => (
              <button key={n} type="button" aria-pressed={months === n} onClick={() => onChange({ ...value, months: String(n) })}>
                {n} months
              </button>
            ))}
          </div>
          <div className="spread-row">
            <label>
              <span>Months</span>
              <input type="number" inputMode="numeric" min={2} max={MAX_SPREAD_MONTHS} value={value.months} onChange={(event) => onChange({ ...value, months: event.target.value })} />
            </label>
            <label>
              <span>Starting</span>
              <select value={from} onChange={(event) => onChange({ ...value, from: event.target.value === paid ? "" : event.target.value })}>
                {options.map((month) => (
                  <option key={month} value={month}>{formatMonthLong(month)}</option>
                ))}
              </select>
            </label>
          </div>
          <p className="spread-note">
            {months == null
              ? `Enter 2 to ${MAX_SPREAD_MONTHS} months.`
              : `${each != null ? `${money(each)} a month` : `${months} equal parts`} in reports, ${spreadRange(from, addMonths(from, months - 1))}. The full amount still leaves the balance on the payment date.`}
          </p>
        </div>
      ) : null}
    </section>
  );
}

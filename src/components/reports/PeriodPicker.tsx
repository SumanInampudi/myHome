import { formatPeriodRange, monthStartISO, todayISO, weekStartISO, yearStartISO } from "../../format";
import { IndianDateInput } from "../ui/inputs";

export type PeriodId = "week" | "month" | "year" | "all" | "custom";

export function periodBounds(period: PeriodId, from: string, to: string): { from?: string; to?: string } {
  if (period === "week") return { from: weekStartISO(), to: todayISO() };
  if (period === "month") return { from: monthStartISO(), to: todayISO() };
  if (period === "year") return { from: yearStartISO(), to: todayISO() };
  if (period === "custom") return { from, to };
  return {};
}

const options: { id: PeriodId; label: string }[] = [
  { id: "week", label: "This week" },
  { id: "month", label: "This month" },
  { id: "year", label: "This year" },
  { id: "all", label: "All time" },
  { id: "custom", label: "Custom range" },
];

export function PeriodPicker({
  period,
  from,
  to,
  onPeriod,
  onFrom,
  onTo,
}: {
  period: PeriodId;
  from: string;
  to: string;
  onPeriod: (period: PeriodId) => void;
  onFrom: (value: string) => void;
  onTo: (value: string) => void;
}) {
  const bounds = periodBounds(period, from, to);
  const caption = formatPeriodRange(bounds.from, bounds.to);

  return (
    <div className="period-slim">
      <div className="period-slim-row">
        <label className="period-slim-pick">
          <span>Period</span>
          <select aria-label="Report period" value={period} onChange={(event) => onPeriod(event.target.value as PeriodId)}>
            {options.map((option) => (
              <option key={option.id} value={option.id}>
                {option.label}
              </option>
            ))}
          </select>
        </label>
        <p className="period-slim-caption" aria-live="polite">
          {caption}
        </p>
      </div>
      {period === "custom" ? (
        <div className="period-slim-range">
          <IndianDateInput required label="From" value={from} onChange={onFrom} />
          <span aria-hidden="true">to</span>
          <IndianDateInput required label="To" value={to} onChange={onTo} />
        </div>
      ) : null}
    </div>
  );
}

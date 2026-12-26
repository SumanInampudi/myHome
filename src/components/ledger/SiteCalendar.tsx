import { addMonths, formatDateLong, formatMonthLong, moneyShort, moneyWhole } from "../../format";
import { Icon } from "../ui";
import { monthCells } from "./ExpenseCalendar";

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

export function SiteCalendar({
  month,
  today,
  selectedDay,
  spendByDay,
  onMonthChange,
  onSelectDay,
}: {
  month: string;
  today: string;
  selectedDay: string;
  spendByDay: Map<string, { count: number; totalCents: number }>;
  onMonthChange: (month: string) => void;
  onSelectDay: (day: string) => void;
}) {
  const cells = monthCells(month);
  const weeks: ({ date: string; day: number } | null)[][] = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
  const markedDays = cells.filter((cell) => cell && (spendByDay.get(cell.date)?.count ?? 0) > 0).length;

  return (
    <section className="site-cal" aria-label="Expense days">
      <div className="site-cal-head">
        <button type="button" className="site-cal-nav" aria-label="Previous month" onClick={() => onMonthChange(addMonths(month, -1))}>
          <Icon name="prev" />
        </button>
        <div>
          <strong>{formatMonthLong(month)}</strong>
          <small>{markedDays === 1 ? "1 day with expenses" : `${markedDays} days with expenses`}</small>
        </div>
        <button type="button" className="site-cal-nav" aria-label="Next month" onClick={() => onMonthChange(addMonths(month, 1))}>
          <Icon name="next" />
        </button>
      </div>
      <p className="site-cal-selected">{formatDateLong(selectedDay)}</p>
      <div className="site-cal-weekdays" aria-hidden="true">
        {WEEKDAYS.map((label) => (
          <span key={label}>{label}</span>
        ))}
      </div>
      <div className="site-cal-grid" key={month} role="grid" aria-label={`Expense days for ${formatMonthLong(month)}`}>
        {weeks.map((week, weekIndex) => (
          <div key={`week-${weekIndex}`} className="site-cal-week" role="row">
            {week.map((cell, index) => {
              if (!cell) return <span key={`empty-${weekIndex}-${index}`} className="site-cal-day empty" />;
              const spend = spendByDay.get(cell.date);
              const hasExpense = Boolean(spend && spend.count > 0);
              const selected = selectedDay === cell.date;
              const isToday = cell.date === today;
              return (
                <button
                  key={cell.date}
                  type="button"
                  role="gridcell"
                  className={["site-cal-day", hasExpense ? "has-expense pulse" : "", selected ? "selected" : "", isToday ? "today" : ""]
                    .filter(Boolean)
                    .join(" ")}
                  data-site-day={cell.date}
                  aria-pressed={selected}
                  aria-label={[
                    formatDateLong(cell.date),
                    hasExpense ? `${spend!.count} ${spend!.count === 1 ? "expense" : "expenses"}, ${moneyWhole(spend!.totalCents)}` : "no expenses",
                  ].join(", ")}
                  onClick={() => onSelectDay(cell.date)}
                >
                  <span>{cell.day}</span>
                  {hasExpense ? <small>{moneyShort(spend!.totalCents)}</small> : <i aria-hidden="true" />}
                </button>
              );
            })}
          </div>
        ))}
      </div>
      {selectedDay !== today ? (
        <button type="button" className="site-cal-today" onClick={() => onSelectDay(today)}>
          Today
        </button>
      ) : (
        <p className="site-cal-hint">Marked days have expenses. Tap a day to open it.</p>
      )}
    </section>
  );
}

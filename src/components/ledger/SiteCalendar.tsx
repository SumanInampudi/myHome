import { addMonths, formatDateLong, formatMonthLong, moneyShort, moneyWhole } from "../../format";
import { Icon } from "../ui";
import { monthCells } from "./ExpenseCalendar";

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

export function SiteCalendar({
  month,
  today,
  selectedDay,
  spendByDay,
  revenueByDay,
  flaggedDays,
  onMonthChange,
  onSelectDay,
}: {
  month: string;
  today: string;
  selectedDay: string;
  spendByDay: Map<string, { count: number; totalCents: number }>;
  revenueByDay?: Map<string, { count: number; totalCents: number }>;
  flaggedDays?: Set<string>;
  onMonthChange: (month: string) => void;
  onSelectDay: (day: string) => void;
}) {
  const cells = monthCells(month);
  const weeks: ({ date: string; day: number } | null)[][] = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
  const markedDays = cells.filter((cell) => cell && (spendByDay.get(cell.date)?.count ?? 0) > 0).length;
  let monthOut = 0;
  let monthIn = 0;
  for (const cell of cells) {
    if (!cell) continue;
    monthOut += spendByDay.get(cell.date)?.totalCents ?? 0;
    monthIn += revenueByDay?.get(cell.date)?.totalCents ?? 0;
  }

  return (
    <section className="site-cal" aria-label="Expense days">
      <div className="site-cal-head">
        <button type="button" className="site-cal-nav" aria-label="Previous month" onClick={() => onMonthChange(addMonths(month, -1))}>
          <Icon name="prev" />
        </button>
        <div>
          <strong>{formatMonthLong(month)}</strong>
          <small>{markedDays === 1 ? "1 day with expenses" : `${markedDays} days with expenses`}</small>
          {revenueByDay ? (
            <small className="site-cal-totals">
              <span className="out">Out {moneyWhole(monthOut)}</span>
              <span className="in">In {moneyWhole(monthIn)}</span>
            </small>
          ) : null}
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
              const income = revenueByDay?.get(cell.date);
              const hasIncome = Boolean(income && income.count > 0);
              const flagged = Boolean(flaggedDays?.has(cell.date));
              const selected = selectedDay === cell.date;
              const isToday = cell.date === today;
              return (
                <button
                  key={cell.date}
                  type="button"
                  role="gridcell"
                  className={["site-cal-day", hasExpense ? "has-expense pulse" : "", hasIncome ? "has-income" : "", selected ? "selected" : "", isToday ? "today" : ""]
                    .filter(Boolean)
                    .join(" ")}
                  data-site-day={cell.date}
                  aria-pressed={selected}
                  aria-label={[
                    formatDateLong(cell.date),
                    hasExpense ? `${spend!.count} ${spend!.count === 1 ? "expense" : "expenses"}, ${moneyWhole(spend!.totalCents)}` : "no expenses",
                    hasIncome ? `income ${moneyWhole(income!.totalCents)}` : "",
                    flagged ? "needs review" : "",
                  ]
                    .filter(Boolean)
                    .join(", ")}
                  onClick={() => onSelectDay(cell.date)}
                >
                  <span>{cell.day}</span>
                  {hasExpense ? <small>{moneyShort(spend!.totalCents)}</small> : <i aria-hidden="true" />}
                  {hasIncome ? <b className="site-cal-in" aria-hidden="true" title={`In ${moneyWhole(income!.totalCents)}`} /> : null}
                  {flagged ? <b className="site-cal-flag" aria-hidden="true" title="Needs review" /> : null}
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
        <p className="site-cal-hint">
          {revenueByDay
            ? `Marked days have expenses; a green dot means income${flaggedDays?.size ? ", an amber dot means review" : ""}. Tap a day to open it.`
            : "Marked days have expenses. Tap a day to open it."}
        </p>
      )}
    </section>
  );
}

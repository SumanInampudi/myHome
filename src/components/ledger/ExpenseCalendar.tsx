import { useRef } from "react";
import leaf from "../../../brand/archive/logo-icon.svg";
import { addMonths, formatDateLong, formatMonthLong, moneyShort, moneyWhole, weekStartOfISO } from "../../format";
import { Button, Icon } from "../ui";

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

export type DaySpend = { count: number; totalCents: number };
export type CalendarMode = "split" | "in" | "out";

/** Monday-first calendar cells for a YYYY-MM month. */
export function monthCells(month: string): ({ date: string; day: number } | null)[] {
  const year = Number(month.slice(0, 4));
  const mon = Number(month.slice(5, 7));
  const first = new Date(Date.UTC(year, mon - 1, 1));
  const daysInMonth = new Date(Date.UTC(year, mon, 0)).getUTCDate();
  const mondayOffset = (first.getUTCDay() + 6) % 7;
  const cells: ({ date: string; day: number } | null)[] = [];
  for (let i = 0; i < mondayOffset; i += 1) cells.push(null);
  for (let day = 1; day <= daysInMonth; day += 1) {
    cells.push({ date: `${month}-${String(day).padStart(2, "0")}`, day });
  }
  while (cells.length % 7 !== 0) cells.push(null);
  return cells;
}

function weekSums(week: ({ date: string; day: number } | null)[], spendByDay: Map<string, DaySpend>, revenueByDay: Map<string, DaySpend>) {
  let outCents = 0;
  let inCents = 0;
  for (const cell of week) {
    if (!cell) continue;
    outCents += spendByDay.get(cell.date)?.totalCents ?? 0;
    inCents += revenueByDay.get(cell.date)?.totalCents ?? 0;
  }
  return { outCents, inCents };
}

/** Short on phone, full amount on wider screens. Tip only wraps the short form. */
function CalMoney({ cents }: { cents: number }) {
  const full = moneyWhole(cents);
  return (
    <>
      <span className="cal-money-short cal-tip" data-tip={full}>
        {moneyShort(cents)}
      </span>
      <span className="cal-money-full">{full}</span>
    </>
  );
}

export function ExpenseCalendar({
  month,
  today,
  selectedDay,
  spendByDay,
  revenueByDay,
  monthOutCents,
  monthInCents,
  onMonthChange,
  onSelectDay,
  onEmptyAdd,
  emptyAddLabel,
  mode = "split",
}: {
  month: string;
  today: string;
  selectedDay: string | null;
  spendByDay: Map<string, DaySpend>;
  revenueByDay: Map<string, DaySpend>;
  monthOutCents: number;
  monthInCents: number;
  onMonthChange: (month: string) => void;
  onSelectDay: (day: string) => void;
  onEmptyAdd?: () => void;
  emptyAddLabel?: string;
  mode?: CalendarMode;
}) {
  const cells = monthCells(month);
  const lastMonth = useRef(month);
  const slide = month > lastMonth.current ? "next" : month < lastMonth.current ? "prev" : "stay";
  lastMonth.current = month;
  const weeks: ({ date: string; day: number } | null)[][] = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
  const monthNet = monthInCents - monthOutCents;
  const showOut = mode === "split" || mode === "out";
  const showIn = mode === "split" || mode === "in";
  const leafTone = mode === "out" || (mode === "split" && monthNet < 0) ? "out" : "in";
  const monthEmpty =
    mode === "out" ? monthOutCents === 0 : mode === "in" ? monthInCents === 0 : monthOutCents === 0 && monthInCents === 0;
  const emptyNoun = mode === "in" ? "revenue" : mode === "out" ? "expenses" : "activity";

  return (
    <section className={["expense-calendar", `mode-${mode}`].join(" ")}>
      <img key={`${month}-${leafTone}`} className={`cal-leaf ${leafTone}`} src={leaf} alt="" aria-hidden="true" />
      <header className="cal-head">
        <div className="cal-nav">
          <Button size="small" aria-label="Previous month" onClick={() => onMonthChange(addMonths(month, -1))}>
            ‹
          </Button>
          <div className="cal-title-group">
            <strong>{formatMonthLong(month)}</strong>
            <div className="cal-month-stats" data-month-total={month}>
              {showOut ? (
                <span className="cal-stat out">
                  <em>{mode === "out" ? "Total" : "Out"}</em>
                  <b>
                    <CalMoney cents={monthOutCents} />
                  </b>
                </span>
              ) : null}
              {showIn ? (
                <span className="cal-stat in">
                  <em>{mode === "in" ? "Total" : "In"}</em>
                  <b>
                    <CalMoney cents={monthInCents} />
                  </b>
                </span>
              ) : null}
              {mode === "split" ? (
                <span className={["cal-stat net", monthNet < 0 ? "negative" : ""].filter(Boolean).join(" ")}>
                  <em>Net</em>
                  <b>
                    <CalMoney cents={monthNet} />
                  </b>
                </span>
              ) : null}
            </div>
          </div>
          <Button size="small" aria-label="Next month" onClick={() => onMonthChange(addMonths(month, 1))}>
            ›
          </Button>
        </div>
      </header>
      <div className="cal-weekdays" aria-hidden="true">
        {WEEKDAYS.map((label) => (
          <span key={label}>{label}</span>
        ))}
        <span className="cal-week-label">Week</span>
      </div>
      <div className={`cal-grid cal-slide-${slide}`} key={month} role="grid" aria-label={`${mode === "in" ? "Revenue" : mode === "out" ? "Expenses" : "Day report"} for ${formatMonthLong(month)}`}>
        {weeks.map((week, weekIndex) => {
          const { outCents, inCents } = weekSums(week, spendByDay, revenueByDay);
          const weekOut = showOut ? outCents : 0;
          const weekIn = showIn ? inCents : 0;
          const hasWeek = weekOut > 0 || weekIn > 0;
          const weekStart = week.find((cell) => cell)?.date ?? `week-${weekIndex}`;
          return (
            <div key={`week-${weekIndex}`} className="cal-week" role="row">
              {week.map((cell, index) => {
                if (!cell) return <span key={`empty-${weekIndex}-${index}`} className="cal-cell empty" />;
                const spend = spendByDay.get(cell.date);
                const revenue = revenueByDay.get(cell.date);
                const hasOut = showOut && Boolean(spend && spend.count > 0);
                const hasIn = showIn && Boolean(revenue && revenue.count > 0);
                const selected = selectedDay === cell.date;
                const isToday = cell.date === today;
                return (
                  <button
                    key={cell.date}
                    type="button"
                    role="gridcell"
                    className={[
                      "cal-cell",
                      hasOut ? "has-out" : "",
                      hasIn ? "has-in" : "",
                      selected ? "selected" : "",
                      isToday ? "today" : "",
                    ]
                      .filter(Boolean)
                      .join(" ")}
                    data-cal-day={cell.date}
                    aria-pressed={selected}
                    aria-label={[
                      formatDateLong(cell.date),
                      hasOut ? `out ${moneyWhole(spend!.totalCents)}` : null,
                      hasIn ? `in ${moneyWhole(revenue!.totalCents)}` : null,
                      !hasOut && !hasIn ? "no activity" : null,
                    ]
                      .filter(Boolean)
                      .join(", ")}
                    onClick={() => onSelectDay(cell.date)}
                  >
                    <span className="cal-day">{cell.day}</span>
                    {hasOut ? (
                      <span className="cal-amount out">
                        <CalMoney cents={spend!.totalCents} />
                      </span>
                    ) : null}
                    {hasIn ? (
                      <span className="cal-amount in">
                        <CalMoney cents={revenue!.totalCents} />
                      </span>
                    ) : null}
                    {!hasOut && !hasIn ? <span className="cal-amount quiet">—</span> : null}
                  </button>
                );
              })}
              <div
                className={["cal-week-total", hasWeek ? "has-activity" : ""].filter(Boolean).join(" ")}
                data-cal-week={weekStart.includes("week-") ? undefined : weekStartOfISO(weekStart)}
                role="gridcell"
                aria-label={
                  mode === "in"
                    ? `Week total ${moneyWhole(weekIn)}`
                    : mode === "out"
                      ? `Week total ${moneyWhole(weekOut)}`
                      : `Week out ${moneyWhole(weekOut)}, in ${moneyWhole(weekIn)}`
                }
              >
                <span className="cal-week-caption">Week</span>
                {weekOut > 0 ? <strong className="out">{moneyWhole(weekOut)}</strong> : null}
                {weekIn > 0 ? <strong className="in">{moneyWhole(weekIn)}</strong> : null}
                {!hasWeek ? <strong className="quiet">—</strong> : null}
              </div>
            </div>
          );
        })}
      </div>
      {monthEmpty ? (
        <div className="cal-empty">
          <p>
            No {emptyNoun} in {formatMonthLong(month)} yet.
          </p>
          {onEmptyAdd ? (
            <Button size="small" tone="primary" onClick={onEmptyAdd}>
              <Icon name="plus" /> {emptyAddLabel ?? `Add ${mode === "in" ? "revenue" : "expense"}`}
            </Button>
          ) : null}
        </div>
      ) : (
        <p className="cal-hint">
          <Icon name="calendar" />{" "}
          {mode === "in"
            ? "Tap a day to open its revenue."
            : mode === "out"
              ? "Tap a day to open its expenses."
              : "Green is revenue, red is expenses. Tap a day for the day report."}
        </p>
      )}
    </section>
  );
}

import { useRef, useState } from "react";
import { formatMonthLong, money } from "../../format";
import { indexAt } from "../../visuals";

type MonthMark = { month: string; cents: number; page: number };

export function TimelineScrubber({
  months,
  activeMonths,
  onPick,
}: {
  months: MonthMark[];
  activeMonths: Set<string>;
  onPick: (page: number) => void;
}) {
  const bar = useRef<HTMLDivElement>(null);
  const [hover, setHover] = useState<number | null>(null);
  const dragging = useRef(false);
  const max = Math.max(...months.map((row) => row.cents), 1);

  function pickAt(clientX: number) {
    const rect = bar.current?.getBoundingClientRect();
    if (!rect) return;
    const index = indexAt(clientX - rect.left, rect.width, months.length);
    setHover(index);
    onPick(months[index].page);
  }

  const shown = hover == null ? null : months[hover];

  return (
    <div className="scrubber">
      <div
        ref={bar}
        className="scrubber-bar"
        role="group"
        aria-label="Jump to a month"
        onPointerDown={(event) => {
          if ((event.target as HTMLElement).closest("button")) return;
          dragging.current = true;
          event.currentTarget.setPointerCapture(event.pointerId);
          pickAt(event.clientX);
        }}
        onPointerMove={(event) => {
          if (dragging.current) pickAt(event.clientX);
        }}
        onPointerUp={() => {
          dragging.current = false;
        }}
        onPointerCancel={() => {
          dragging.current = false;
        }}
        onPointerLeave={() => {
          if (!dragging.current) setHover(null);
        }}
      >
        {months.map((row, index) => (
          <button
            key={row.month}
            type="button"
            className={activeMonths.has(row.month) ? "on" : undefined}
            aria-label={`${formatMonthLong(row.month)}, ${money(row.cents)}`}
            title={`${formatMonthLong(row.month)} · ${money(row.cents)}`}
            onPointerEnter={() => setHover(index)}
            onPointerDown={(event) => {
              dragging.current = true;
              bar.current?.setPointerCapture(event.pointerId);
              setHover(index);
              onPick(row.page);
            }}
            onClick={() => onPick(row.page)}
          >
            <i style={{ height: `${18 + (row.cents / max) * 82}%` }} />
          </button>
        ))}
      </div>
      <div className="scrubber-key" aria-live="polite">
        <span>{formatMonthLong(months[0].month)}</span>
        <b>{shown ? `${formatMonthLong(shown.month)} · ${money(shown.cents)}` : "Drag to jump"}</b>
        <span>{formatMonthLong(months[months.length - 1].month)}</span>
      </div>
    </div>
  );
}

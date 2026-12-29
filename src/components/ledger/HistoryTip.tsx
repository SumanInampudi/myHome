import { PersonName } from "../Avatar";
import { useEffect, useId, useRef, useState } from "react";
import { maskAmounts, formatDateTime } from "../../format";
import type { LedgerLog } from "../../types";
import { Icon } from "../ui/Icon";

export function HistoryTip({ entries }: { entries: LedgerLog[] }) {
  const [open, setOpen] = useState(false);
  const [place, setPlace] = useState({ top: 0, left: 0, flip: false });
  const tipId = useId();
  const root = useRef<HTMLSpanElement>(null);
  const rows = entries.length > 0 ? entries : [{ action: "created" as const, actorName: "Unknown", detail: "No log was recorded.", at: "" }];

  function placeAt(target: HTMLElement) {
    const rect = target.getBoundingClientRect();
    const width = 300;
    const left = Math.min(Math.max(12, rect.left), window.innerWidth - width - 12);
    const flip = rect.bottom + 240 > window.innerHeight && rect.top > 180;
    setPlace({ top: flip ? rect.top - 8 : rect.bottom + 8, left, flip });
  }

  function show(target: HTMLElement) {
    placeAt(target);
    setOpen(true);
  }

  useEffect(() => {
    if (!open) return;
    function onPointer(event: PointerEvent) {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    }
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <span
      className="history"
      ref={root}
      onMouseEnter={(event) => show(event.currentTarget)}
      onMouseLeave={() => setOpen(false)}
    >
      <button
        type="button"
        className="icon-btn"
        aria-label="Transaction log"
        aria-expanded={open}
        aria-describedby={open ? tipId : undefined}
        title="Transaction log"
        onClick={(event) => {
          event.stopPropagation();
          if (open) {
            setOpen(false);
            return;
          }
          show(event.currentTarget.parentElement ?? event.currentTarget);
        }}
        onFocus={(event) => show(event.currentTarget.parentElement ?? event.currentTarget)}
      >
        <Icon name="history" />
      </button>
      {open ? (
        <span id={tipId} className={place.flip ? "history-card flip" : "history-card"} role="tooltip" style={{ top: place.top, left: place.left }}>
          <b>Transaction log</b>
          <ol>
            {rows.map((entry, index) => (
              <li key={`${entry.at}-${index}`}>
                <span>
                  {entry.detail.startsWith("Note:") ? "Note" : entry.action === "created" ? "Created" : "Modified"} by <PersonName name={entry.actorName} />
                </span>
                {entry.at ? <time>{formatDateTime(entry.at)}</time> : null}
                {entry.detail ? <p>{maskAmounts(entry.detail.startsWith("Note:") ? entry.detail.slice(5).trim() : entry.detail)}</p> : null}
              </li>
            ))}
          </ol>
        </span>
      ) : null}
    </span>
  );
}

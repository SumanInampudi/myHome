import { useId, useState } from "react";
import { formatDateTime } from "../../format";
import type { LedgerLog } from "../../types";
import { Icon } from "../ui/Icon";

export function HistoryTip({ entries }: { entries: LedgerLog[] }) {
  const [open, setOpen] = useState(false);
  const [place, setPlace] = useState({ top: 0, left: 0, flip: false });
  const tipId = useId();
  const rows = entries.length > 0 ? entries : [{ action: "created" as const, actorName: "Unknown", detail: "No log was recorded.", at: "" }];

  function show(target: HTMLElement) {
    const rect = target.getBoundingClientRect();
    const width = 300;
    const left = Math.min(Math.max(12, rect.left), window.innerWidth - width - 12);
    const flip = rect.bottom + 240 > window.innerHeight && rect.top > 180;
    setPlace({ top: flip ? rect.top - 8 : rect.bottom + 8, left, flip });
    setOpen(true);
  }

  return (
    <span className="history" onMouseEnter={(event) => show(event.currentTarget)} onMouseLeave={() => setOpen(false)}>
      <button
        type="button"
        className="icon-btn"
        aria-label="Transaction log"
        aria-describedby={open ? tipId : undefined}
        onFocus={(event) => show(event.currentTarget.parentElement ?? event.currentTarget)}
        onBlur={() => setOpen(false)}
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
                  {entry.detail.startsWith("Note:") ? "Note" : entry.action === "created" ? "Created" : "Modified"} by {entry.actorName}
                </span>
                {entry.at ? <time>{formatDateTime(entry.at)}</time> : null}
                {entry.detail ? <p>{entry.detail.startsWith("Note:") ? entry.detail.slice(5).trim() : entry.detail}</p> : null}
              </li>
            ))}
          </ol>
        </span>
      ) : null}
    </span>
  );
}

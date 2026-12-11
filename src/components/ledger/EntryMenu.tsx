import { useEffect, useId, useRef, useState } from "react";
import type { CategoryFamily } from "../../categoryFamily";
import type { LedgerLog } from "../../types";
import { Icon } from "../ui/Icon";
import { HistoryTip } from "./HistoryTip";

export function NoteName({ name, note, family = "other" }: { name: string; note: string; family?: CategoryFamily }) {
  const [mode, setMode] = useState<"closed" | "hover" | "pinned">("closed");
  const [place, setPlace] = useState({ top: 0, left: 0, flip: false });
  const tipId = useId();
  const shown = mode !== "closed" && note !== "";

  function placeAt(target: HTMLElement) {
    const rect = target.getBoundingClientRect();
    const width = 240;
    const left = Math.min(Math.max(8, rect.left), window.innerWidth - width - 8);
    const below = rect.bottom + 8;
    const flip = below + 72 > window.innerHeight && rect.top > 80;
    setPlace({ top: flip ? rect.top - 8 : below, left, flip });
  }

  if (!note) return <b className={`day-name family-${family}`}>{name}</b>;

  return (
    <button
      type="button"
      className={`day-name has-note family-${family}`}
      aria-label={`${name}. ${note}`}
      aria-describedby={shown ? tipId : undefined}
      onMouseEnter={(event) => {
        placeAt(event.currentTarget);
        setMode((current) => (current === "pinned" ? current : "hover"));
      }}
      onMouseLeave={() => setMode((current) => (current === "pinned" ? current : "closed"))}
      onFocus={(event) => {
        placeAt(event.currentTarget);
        setMode((current) => (current === "pinned" ? current : "hover"));
      }}
      onBlur={() => setMode((current) => (current === "pinned" ? current : "closed"))}
      onClick={(event) => {
        placeAt(event.currentTarget);
        setMode((current) => (current === "pinned" ? "closed" : "pinned"));
      }}
    >
      <span className="day-name-text">{name}</span>
      {shown ? (
        <span id={tipId} className="note-pop" role="tooltip" style={{ top: place.top, left: place.left, transform: place.flip ? "translateY(-100%)" : undefined }}>
          {note}
        </span>
      ) : null}
    </button>
  );
}

export function EntryMenu({
  needsReview,
  onReview,
  log,
}: {
  needsReview: boolean;
  onReview: () => void;
  log: LedgerLog[];
}) {
  const [open, setOpen] = useState(false);
  const [box, setBox] = useState({ top: 0, left: 0 });
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    function onPointer(event: MouseEvent) {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    }
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  function toggle(target: HTMLElement) {
    const rect = target.getBoundingClientRect();
    const width = 84;
    const left = Math.max(8, Math.min(rect.right - width, window.innerWidth - width - 8));
    const flip = rect.bottom + 52 > window.innerHeight && rect.top > 52;
    setBox({ top: flip ? rect.top - 46 : rect.bottom + 6, left });
    setOpen((value) => !value);
  }

  return (
    <div className="entry-menu" ref={root}>
      <button
        type="button"
        className={needsReview ? "icon-btn flagged" : "icon-btn"}
        aria-label="Entry actions"
        aria-expanded={open}
        onClick={(event) => toggle(event.currentTarget)}
      >
        <Icon name="leaf" />
      </button>
      {open ? (
        <div className="entry-menu-pop" role="menu" style={{ top: box.top, left: box.left }}>
          <HistoryTip entries={log} />
          <button
            className={needsReview ? "icon-btn flagged" : "icon-btn"}
            type="button"
            aria-label={needsReview ? "Open review notes" : "Flag for review"}
            title={needsReview ? "Review notes" : "Flag for review"}
            onClick={() => {
              setOpen(false);
              onReview();
            }}
          >
            <Icon name="flag" />
          </button>
        </div>
      ) : null}
    </div>
  );
}

import { PersonName } from "../Avatar";
import { useEffect, useId, useRef, useState } from "react";
import type { CategoryFamily } from "../../categoryFamily";
import type { LedgerLog } from "../../types";
import { maskAmounts, formatDateTime } from "../../format";
import { Icon, type IconName } from "../ui/Icon";

/** Only one category note open at a time. */
let closeActiveNote: (() => void) | null = null;

function useFineHover() {
  const [fine, setFine] = useState(() =>
    typeof window !== "undefined" && window.matchMedia("(hover: hover) and (pointer: fine)").matches,
  );
  useEffect(() => {
    const mq = window.matchMedia("(hover: hover) and (pointer: fine)");
    const apply = () => setFine(mq.matches);
    apply();
    mq.addEventListener("change", apply);
    return () => mq.removeEventListener("change", apply);
  }, []);
  return fine;
}

export function NoteName({ name, note, family = "other", icon }: { name: string; note: string; family?: CategoryFamily; icon?: IconName }) {
  const [open, setOpen] = useState(false);
  const [place, setPlace] = useState({ top: 0, left: 0, flip: false });
  const tipId = useId();
  const root = useRef<HTMLButtonElement>(null);
  const fineHover = useFineHover();

  function placeAt(target: HTMLElement) {
    const rect = target.getBoundingClientRect();
    const width = 240;
    const left = Math.min(Math.max(8, rect.left), window.innerWidth - width - 8);
    const below = rect.bottom + 8;
    const flip = below + 72 > window.innerHeight && rect.top > 80;
    setPlace({ top: flip ? rect.top - 8 : below, left, flip });
  }

  const closer = useRef(() => {});
  closer.current = () => setOpen(false);

  function show(target: HTMLElement, asHoverTip: boolean) {
    if (closeActiveNote && closeActiveNote !== closer.current) closeActiveNote();
    if (asHoverTip) placeAt(target);
    setOpen(true);
    closeActiveNote = closer.current;
  }

  function hide() {
    setOpen(false);
    if (closeActiveNote === closer.current) closeActiveNote = null;
  }

  useEffect(() => {
    if (!open || fineHover) return;
    function onPointer(event: PointerEvent) {
      const block = root.current?.closest(".note-name-block");
      if (!block?.contains(event.target as Node)) {
        setOpen(false);
        if (closeActiveNote === closer.current) closeActiveNote = null;
      }
    }
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setOpen(false);
        if (closeActiveNote === closer.current) closeActiveNote = null;
      }
    }
    document.addEventListener("pointerdown", onPointer, true);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer, true);
      document.removeEventListener("keydown", onKey);
    };
  }, [open, fineHover]);

  useEffect(() => () => {
    if (closeActiveNote === closer.current) closeActiveNote = null;
  }, []);

  if (!note) {
    return (
      <b className={`day-name family-${family}`}>
        {icon ? <Icon name={icon} /> : null}
        <span className="day-name-text">{name}</span>
      </b>
    );
  }

  return (
    <span className="note-name-block">
      <button
        ref={root}
        type="button"
        className={`day-name has-note family-${family}${open && !fineHover ? " note-open" : ""}`}
        aria-label={`${name}. ${note}`}
        aria-expanded={open}
        aria-describedby={open ? tipId : undefined}
        onMouseEnter={(event) => {
          if (fineHover) show(event.currentTarget, true);
        }}
        onMouseLeave={() => {
          if (fineHover) hide();
        }}
        onClick={(event) => {
          if (fineHover) return;
          event.preventDefault();
          if (open) {
            hide();
            return;
          }
          show(event.currentTarget, false);
        }}
      >
        {icon ? <Icon name={icon} /> : null}
        <span className="day-name-text">{name}</span>
      </button>
      {open && fineHover ? (
        <span
          id={tipId}
          className="note-pop"
          role="tooltip"
          style={{ top: place.top, left: place.left, transform: place.flip ? "translateY(-100%)" : undefined }}
        >
          {note}
        </span>
      ) : null}
      {open && !fineHover ? (
        <span id={tipId} className="note-inline" role="note">
          {note}
        </span>
      ) : null}
    </span>
  );
}

export function EntryMenu({
  needsReview,
  onReview,
  log,
  locked,
  receiptName,
  receiptKind,
  receiptId,
  onAttachReceipt,
  clipNod,
  note,
  onEdit,
  onLock,
}: {
  needsReview: boolean;
  onReview: () => void;
  log: LedgerLog[];
  locked?: boolean;
  receiptName?: string | null;
  receiptKind?: "expenses" | "investments";
  receiptId?: string;
  onAttachReceipt?: (file: File) => void;
  clipNod?: boolean;
  note?: string;
  onEdit?: () => void;
  onLock?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [panel, setPanel] = useState<"menu" | "history">("menu");
  const [box, setBox] = useState({ top: 0, left: 0, flip: false });
  const root = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const historyRows =
    log.length > 0 ? log : [{ action: "created" as const, actorName: "Unknown", detail: "No log was recorded.", at: "" }];

  useEffect(() => {
    if (!open) return;
    function onPointer(event: MouseEvent) {
      if (!root.current?.contains(event.target as Node)) {
        setOpen(false);
        setPanel("menu");
      }
    }
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setOpen(false);
        setPanel("menu");
      }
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
    const width = 220;
    const left = Math.max(8, Math.min(rect.right - width, window.innerWidth - width - 8));
    const flip = rect.bottom + 200 > window.innerHeight && rect.top > 140;
    setBox({ top: flip ? rect.top - 6 : rect.bottom + 6, left, flip });
    setPanel("menu");
    setOpen((value) => !value);
  }

  const showReceipt = Boolean(receiptKind && receiptId);
  const canAttach = Boolean(onAttachReceipt) && !locked && !receiptName;

  return (
    <div className="entry-menu" ref={root}>
      <button
        type="button"
        className={needsReview ? "icon-btn flagged" : "icon-btn"}
        aria-label="More actions"
        aria-expanded={open}
        title="More"
        onClick={(event) => toggle(event.currentTarget)}
      >
        <Icon name="more" />
      </button>
      {open ? (
        <div
          className={panel === "history" ? "entry-menu-pop entry-menu-pop-history" : "entry-menu-pop"}
          role="menu"
          style={{
            top: box.top,
            left: box.left,
            transform: box.flip ? "translateY(-100%)" : undefined,
          }}
        >
          {panel === "history" ? (
            <div className="entry-menu-history">
              <button type="button" className="entry-menu-item" onClick={() => setPanel("menu")}>
                <Icon name="back" />
                <span>Back</span>
              </button>
              <b className="entry-menu-heading">Transaction log</b>
              <ol className="entry-menu-log">
                {historyRows.map((entry, index) => (
                  <li key={`${entry.at}-${index}`}>
                    <span>
                      {entry.detail.startsWith("Note:") ? "Note" : entry.action === "created" ? "Created" : "Modified"} by{" "}
                      <PersonName name={entry.actorName} />
                    </span>
                    {entry.at ? <time>{formatDateTime(entry.at)}</time> : null}
                    {entry.detail ? (
                      <p>{maskAmounts(entry.detail.startsWith("Note:") ? entry.detail.slice(5).trim() : entry.detail)}</p>
                    ) : null}
                  </li>
                ))}
              </ol>
            </div>
          ) : (
            <>
              {note ? <p className="entry-menu-note">{note}</p> : null}
              {onEdit && !locked ? (
                <button
                  type="button"
                  className="entry-menu-item"
                  role="menuitem"
                  onClick={() => {
                    setOpen(false);
                    onEdit();
                  }}
                >
                  <Icon name="pencil" />
                  <span>Edit</span>
                </button>
              ) : null}
              {onLock && !locked ? (
                <button
                  type="button"
                  className="entry-menu-item"
                  role="menuitem"
                  onClick={() => {
                    setOpen(false);
                    onLock();
                  }}
                >
                  <Icon name="unlock" />
                  <span>Lock</span>
                </button>
              ) : null}
              {locked && (onEdit || onLock) ? <p className="entry-menu-note">Locked</p> : null}
              {showReceipt && receiptName ? (
                <a
                  className={clipNod ? "entry-menu-item clip-nod" : "entry-menu-item"}
                  role="menuitem"
                  href={`/api/${receiptKind}/${receiptId}/receipt`}
                  target="_blank"
                  rel="noreferrer"
                  onClick={() => setOpen(false)}
                >
                  <Icon name="paperclip" />
                  <span>Open receipt</span>
                </a>
              ) : null}
              {canAttach ? (
                <button
                  type="button"
                  className="entry-menu-item"
                  role="menuitem"
                  onClick={() => fileRef.current?.click()}
                >
                  <Icon name="paperclip" />
                  <span>Attach receipt</span>
                  <input
                    ref={fileRef}
                    className="sr-only"
                    type="file"
                    accept="image/jpeg,image/png,image/webp,application/pdf"
                    aria-label="Attach a receipt"
                    onChange={(event) => {
                      const file = event.target.files?.[0];
                      event.target.value = "";
                      setOpen(false);
                      if (file && onAttachReceipt) onAttachReceipt(file);
                    }}
                  />
                </button>
              ) : null}
              <button type="button" className="entry-menu-item" role="menuitem" onClick={() => setPanel("history")}>
                <Icon name="history" />
                <span>History</span>
              </button>
              <button
                type="button"
                className={needsReview ? "entry-menu-item flagged" : "entry-menu-item"}
                role="menuitem"
                onClick={() => {
                  setOpen(false);
                  onReview();
                }}
              >
                <Icon name="flag" />
                <span>{needsReview ? "Review notes" : "Flag for review"}</span>
              </button>
            </>
          )}
        </div>
      ) : null}
    </div>
  );
}

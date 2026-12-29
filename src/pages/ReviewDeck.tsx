import { PersonName } from "../components/Avatar";
import { useCallback, useEffect, useRef, useState, type FormEvent, type PointerEvent as ReactPointerEvent } from "react";
import { Link } from "react-router-dom";
import { api, errorMessage } from "../api";
import { confirmClosedMonth } from "../closedMonth";
import { ReceiptGallery } from "../components/ledger/ReceiptSet";
import { reviewLines } from "../components/ledger/ReviewThread";
import { Banner, Button, Icon, PageHeader, useTitle } from "../components/ui";
import { CategoryLabel } from "../components/NamedLabel";
import { apiBook, entryHref, kindLabel, type EntryKind } from "../entryLinks";
import { moneyPlain, maskAmounts, formatDateLong, formatDateTime, money } from "../format";
import type { LedgerLog, Receipt } from "../types";
import { useLoad } from "../useLoad";

type Item = {
  kind: EntryKind;
  id: string;
  amountCents: number;
  date: string;
  label: string;
  note: string;
  enteredByName: string;
  receiptName: string | null;
  receipts: Receipt[];
  log: LedgerLog[];
};

type Queue = { items: Item[]; closedMonths: string[] };
type Leaving = "right" | "left" | "up" | null;

const SWIPE = 90;

export function ReviewDeck() {
  const { data, error, loading, reload } = useLoad(() => api<Queue>("/api/review-queue"));
  const [items, setItems] = useState<Item[]>([]);
  const [index, setIndex] = useState(0);
  const [drag, setDrag] = useState({ x: 0, y: 0 });
  const [leaving, setLeaving] = useState<Leaving>(null);
  const [noteOpen, setNoteOpen] = useState(false);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [failure, setFailure] = useState("");
  const [cleared, setCleared] = useState(0);
  const start = useRef<{ x: number; y: number; id: number } | null>(null);
  const noteRef = useRef<HTMLTextAreaElement>(null);
  useTitle("Review · My Pocket");

  useEffect(() => {
    if (data) {
      setItems(data.items);
      setIndex(0);
    }
  }, [data]);

  const current = items.length ? items[index % items.length] : null;
  const closedMonths = data?.closedMonths ?? [];

  const skip = useCallback(() => {
    if (!current || busy) return;
    setFailure("");
    setMessage(`Kept flagged: ${current.label}`);
    setLeaving("left");
    window.setTimeout(() => {
      setIndex((value) => (items.length ? (value + 1) % items.length : 0));
      setLeaving(null);
      setDrag({ x: 0, y: 0 });
    }, 180);
  }, [current, busy, items.length]);

  const clear = useCallback(async () => {
    if (!current || busy) return;
    if (!(await confirmClosedMonth([current.date], closedMonths))) {
      setDrag({ x: 0, y: 0 });
      return;
    }
    setBusy(true);
    setFailure("");
    setLeaving("right");
    try {
      await api(`/api/${apiBook(current.kind)}/${current.id}/review`, { method: "PATCH", body: JSON.stringify({ needsReview: false }) });
      setCleared((value) => value + 1);
      setMessage(`Cleared: ${current.label} · ${moneyPlain(current.amountCents)}`);
      window.setTimeout(() => {
        setItems((list) => list.filter((item) => item.id !== current.id));
        setIndex((value) => value % Math.max(1, items.length - 1));
        setLeaving(null);
        setDrag({ x: 0, y: 0 });
        setBusy(false);
      }, 180);
    } catch (err) {
      setLeaving(null);
      setDrag({ x: 0, y: 0 });
      setBusy(false);
      setFailure(errorMessage(err, "Could not clear that review."));
    }
  }, [current, busy, closedMonths, items.length]);

  const openNote = useCallback(() => {
    if (!current) return;
    setDrag({ x: 0, y: 0 });
    setNoteOpen(true);
    window.setTimeout(() => noteRef.current?.focus(), 30);
  }, [current]);

  async function sendNote(event: FormEvent) {
    event.preventDefault();
    if (!current) return;
    if (!(await confirmClosedMonth([current.date], closedMonths))) return;
    setBusy(true);
    setFailure("");
    try {
      const saved = await api<{ log: LedgerLog[] }>(`/api/${apiBook(current.kind)}/${current.id}/review-notes`, {
        method: "POST",
        body: JSON.stringify({ note: note.trim() }),
      });
      setItems((list) => list.map((item) => (item.id === current.id ? { ...item, log: saved.log } : item)));
      setNote("");
      setNoteOpen(false);
      setMessage("Note added. The entry stays flagged.");
    } catch (err) {
      setFailure(errorMessage(err, "Could not save that note."));
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (noteOpen) {
        if (event.key === "Escape") setNoteOpen(false);
        return;
      }
      const target = event.target as HTMLElement | null;
      if (target && /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)) return;
      if (event.key === "ArrowRight") {
        event.preventDefault();
        void clear();
      } else if (event.key === "ArrowLeft") {
        event.preventDefault();
        skip();
      } else if (event.key === "ArrowUp") {
        event.preventDefault();
        openNote();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [clear, skip, openNote, noteOpen]);

  function onDown(event: ReactPointerEvent<HTMLElement>) {
    if (busy || noteOpen || (event.target as HTMLElement).closest("a, button")) return;
    start.current = { x: event.clientX, y: event.clientY, id: event.pointerId };
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function onMove(event: ReactPointerEvent<HTMLElement>) {
    if (!start.current || start.current.id !== event.pointerId) return;
    setDrag({ x: event.clientX - start.current.x, y: event.clientY - start.current.y });
  }

  function onUp() {
    if (!start.current) return;
    start.current = null;
    if (drag.x > SWIPE && Math.abs(drag.x) > Math.abs(drag.y)) void clear();
    else if (drag.x < -SWIPE && Math.abs(drag.x) > Math.abs(drag.y)) skip();
    else if (drag.y < -SWIPE) openNote();
    else setDrag({ x: 0, y: 0 });
  }

  const hint = drag.x > 40 ? "clear" : drag.x < -40 ? "skip" : drag.y < -40 ? "note" : null;
  const thread = current ? reviewLines(current.log) : [];

  return (
    <div className="page review-deck">
      <PageHeader
        back="/books"
        title="Review"
        lede={loading ? "Loading…" : items.length ? `${items.length} flagged · ${cleared} cleared this visit` : "Nothing is flagged."}
        action={
          <Button size="small" onClick={() => void reload()}>
            <Icon name="refresh" /> Refresh
          </Button>
        }
      />
      {error ? <Banner tone="error">{error}</Banner> : null}
      {failure ? <Banner tone="error">{failure}</Banner> : null}
      {message ? (
        <p className="deck-status" aria-live="polite">
          {maskAmounts(message)}
        </p>
      ) : null}
      {!loading && !current ? (
        <section className="panel deck-done">
          <h2>All clear</h2>
          <p className="quiet">No entries are waiting for review across expenses, investments, and revenue.</p>
          <Link className="btn ghost" to="/books">
            <Icon name="back" /> Overview
          </Link>
        </section>
      ) : null}
      {current ? (
        <div className="deck-stage">
          <article
            key={current.id}
            className={`deck-card${leaving ? ` leaving-${leaving}` : ""}${hint ? ` hint-${hint}` : ""}`}
            style={leaving ? undefined : { transform: `translate(${drag.x}px, ${Math.min(0, drag.y)}px) rotate(${drag.x / 24}deg)` }}
            onPointerDown={onDown}
            onPointerMove={onMove}
            onPointerUp={onUp}
            onPointerCancel={() => {
              start.current = null;
              setDrag({ x: 0, y: 0 });
            }}
          >
            <header>
              <span className="deck-kind">{kindLabel[current.kind]}</span>
              <span>
                {(index % items.length) + 1} of {items.length}
              </span>
            </header>
            <strong className="deck-amount">{money(current.amountCents)}</strong>
            <h2>{current.kind === "expense" ? <CategoryLabel name={current.label} /> : current.kind === "investment" ? <PersonName name={current.label} /> : current.label}</h2>
            <p className="deck-meta">
              {formatDateLong(current.date)} · entered by <PersonName name={current.enteredByName} />
            </p>
            <ReceiptGallery
              compact
              book={current.kind === "investment" ? "investments" : "expenses"}
              entryId={current.id}
              receipts={current.receipts}
              title={`${current.label} · ${money(current.amountCents)}`}
            />
            {current.note ? <p className="deck-note">{current.note}</p> : null}
            <ol className="review-log">
              {thread.length === 0 ? <li className="quiet">No review notes yet.</li> : null}
              {thread.slice(-4).map((entry, position) => (
                <li key={`${entry.at}-${position}`}>
                  <span>{entry.detail.startsWith("Note:") ? "Note" : "Updated"} by <PersonName name={entry.actorName} /></span>
                  {entry.at ? <time>{formatDateTime(entry.at)}</time> : null}
                  <p>{maskAmounts(entry.detail.startsWith("Note:") ? entry.detail.slice(5).trim() : entry.detail)}</p>
                </li>
              ))}
            </ol>
            <Link className="text-link" to={entryHref(current.kind, current.id)}>
              Open in the books
            </Link>
            <span className="deck-badge clear">Clear</span>
            <span className="deck-badge skip">Keep</span>
            <span className="deck-badge note">Note</span>
          </article>
          {noteOpen ? (
            <form className="review-thread deck-note-box" onSubmit={(event) => void sendNote(event)}>
              <textarea
                ref={noteRef}
                required
                minLength={2}
                maxLength={500}
                rows={3}
                aria-label="Review note"
                placeholder="Add a clarification"
                value={note}
                onChange={(event) => setNote(event.target.value)}
              />
              <div className="form-actions">
                <Button tone="primary" type="submit" disabled={busy}>
                  {busy ? "Saving…" : "Add note"}
                </Button>
                <Button onClick={() => setNoteOpen(false)}>Cancel</Button>
              </div>
            </form>
          ) : null}
          <div className="deck-actions">
            <Button onClick={skip} disabled={busy}>
              ← Keep flagged
            </Button>
            <Button onClick={openNote} disabled={busy}>
              ↑ Note
            </Button>
            <Button tone="primary" onClick={() => void clear()} disabled={busy}>
              Clear review →
            </Button>
          </div>
          <p className="sheet-note deck-help">Swipe right to clear, left to keep it flagged, up to add a note. Arrow keys work too.</p>
        </div>
      ) : null}
    </div>
  );
}

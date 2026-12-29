import { PersonName } from "../Avatar";
import { useState, type FormEvent } from "react";
import { errorMessage } from "../../api";
import { SaveCancelled } from "../../closedMonth";
import { maskAmounts, formatDateTime } from "../../format";
import type { LedgerLog } from "../../types";
import { Button } from "../ui";

export function reviewLines(log: LedgerLog[]) {
  return log.filter((entry) => entry.detail.startsWith("Note:") || entry.detail.startsWith("Review:"));
}

export function ReviewThread({
  needsReview,
  log,
  onSubmit,
  onClear,
  onClose,
}: {
  needsReview: boolean;
  log: LedgerLog[];
  onSubmit: (note: string) => Promise<void>;
  onClear: (note: string) => Promise<void>;
  onClose: () => void;
}) {
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const thread = reviewLines(log);

  async function send(event: FormEvent) {
    event.preventDefault();
    setError("");
    setSaving(true);
    try {
      await onSubmit(note.trim());
      setNote("");
    } catch (err) {
      if (err instanceof SaveCancelled) return;
      setError(errorMessage(err, "Could not save that note."));
    } finally {
      setSaving(false);
    }
  }

  async function clear() {
    const text = note.trim();
    if (text.length === 1) {
      setError("Write a note of at least 2 characters.");
      return;
    }
    setError("");
    setSaving(true);
    try {
      await onClear(text);
      setNote("");
    } catch (err) {
      if (err instanceof SaveCancelled) return;
      setError(errorMessage(err, "Could not clear the review."));
    } finally {
      setSaving(false);
    }
  }

  return (
    <form className="review-thread" onSubmit={(event) => void send(event)}>
      <div className="review-head">
        <b>{needsReview ? "Needs review" : "Review"}</b>
        <button className="text-btn" type="button" onClick={onClose}>
          Close
        </button>
      </div>
      <p className="sheet-note">Anyone can add a note. Every note and flag change is kept in the log.</p>
      {thread.length === 0 ? <p className="empty">No notes yet.</p> : (
        <ol className="review-log">
          {thread.map((entry, index) => (
            <li key={`${entry.at}-${index}`}>
              <span>{entry.detail.startsWith("Note:") ? "Note" : "Updated"} by <PersonName name={entry.actorName} /></span>
              {entry.at ? <time>{formatDateTime(entry.at)}</time> : null}
              <p>{maskAmounts(entry.detail.startsWith("Note:") ? entry.detail.slice(5).trim() : entry.detail)}</p>
            </li>
          ))}
        </ol>
      )}
      {error ? <p className="form-error">{maskAmounts(error)}</p> : null}
      <textarea
        required
        minLength={2}
        maxLength={500}
        rows={3}
        aria-label="Review note"
        placeholder={needsReview ? "Add a clarification" : "What should be looked at?"}
        value={note}
        onChange={(event) => setNote(event.target.value)}
      />
      <div className="form-actions">
        <Button tone="primary" type="submit" disabled={saving}>
          {saving ? "Saving…" : needsReview ? "Add note" : "Flag for review"}
        </Button>
        {needsReview ? (
          <Button type="button" onClick={() => void clear()} disabled={saving}>
            Clear review
          </Button>
        ) : null}
      </div>
    </form>
  );
}

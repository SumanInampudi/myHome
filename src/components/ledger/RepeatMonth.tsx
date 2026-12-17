import { useMemo, useState } from "react";
import { api, errorMessage } from "../../api";
import { addMonths, formatDateLong, formatMonthLong, money, todayISO } from "../../format";
import type { Expense } from "../../types";
import { Banner, Button } from "../ui";
import { CategoryLabel } from "../NamedLabel";

export function RepeatMonth({ entries, onClose, onSaved }: { entries: Expense[]; onClose: () => void; onSaved: () => Promise<void> }) {
  const current = todayISO().slice(0, 7);
  const last = addMonths(current, -1);
  const prior = addMonths(current, -2);
  const lines = useMemo(
    () =>
      entries
        .filter((entry) => entry.spentOn.startsWith(last))
        .sort((left, right) => left.spentOn.localeCompare(right.spentOn) || left.categoryName.localeCompare(right.categoryName) || left.id.localeCompare(right.id)),
    [entries, last],
  );
  const [picked, setPicked] = useState(() => {
    const regular = new Set(entries.filter((entry) => entry.spentOn.startsWith(prior)).map((entry) => entry.categoryId));
    return new Set(lines.filter((entry) => regular.has(entry.categoryId)).map((entry) => entry.id));
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  function toggle(id: string) {
    setPicked((currentPick) => {
      const next = new Set(currentPick);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function confirm() {
    if (picked.size === 0 || saving) return;
    setSaving(true);
    setError("");
    try {
      await api("/api/expenses/repeat", { method: "POST", body: JSON.stringify({ ids: [...picked] }) });
      await onSaved();
    } catch (err) {
      setError(errorMessage(err, "Could not repeat those expenses."));
      setSaving(false);
    }
  }

  return (
    <section className="panel repeat-panel">
      <div className="panel-head">
        <h2>Repeat {formatMonthLong(last)}</h2>
      </div>
      <p className="quiet">
        Checked lines also appeared in {formatMonthLong(prior)}. Confirming copies the category, amount, and note into {formatMonthLong(current)} and flags each one for review.
      </p>
      {error ? <Banner tone="error">{error}</Banner> : null}
      {lines.length === 0 ? (
        <p className="empty">No expenses in {formatMonthLong(last)}.</p>
      ) : (
        <ul className="repeat-list">
          {lines.map((entry) => (
            <li key={entry.id}>
              <label>
                <input type="checkbox" checked={picked.has(entry.id)} onChange={() => toggle(entry.id)} />
                <span className="repeat-copy">
                  <b>
                    <CategoryLabel name={entry.categoryName} />
                  </b>
                  <span>
                    {formatDateLong(entry.spentOn)}
                    {entry.note ? ` · ${entry.note}` : ""}
                  </span>
                </span>
                <b>{money(entry.amountCents)}</b>
              </label>
            </li>
          ))}
        </ul>
      )}
      <div className="form-actions">
        <Button tone="primary" onClick={() => void confirm()} disabled={saving || picked.size === 0}>
          {saving ? "Saving…" : "Confirm"}
        </Button>
        <Button onClick={onClose} disabled={saving}>
          Cancel
        </Button>
      </div>
    </section>
  );
}

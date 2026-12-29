import { useState, type FormEvent } from "react";
import { CARD_METHOD, dueText, owedOn, type Account } from "../accounts";
import { api, errorMessage } from "../api";
import { askConfirm } from "../confirm";
import { formatDateShort, money, paiseToInput, todayISO } from "../format";
import type { NamedOption } from "../types";
import { Banner, BottomSheet, Button, Field, Icon, IndianDateInput, RupeeInput, SheetActions } from "./ui";

type CardDraft = { id: string | null; name: string; opening: string; limit: string; statementDay: string; dueDay: string };
type RefundDraft = { kind: "Refund" | "Cashback"; amount: string; on: string; note: string };

const DAYS = Array.from({ length: 31 }, (_, index) => String(index + 1));

function DaySelect({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  return (
    <select value={value} onChange={(event) => onChange(event.target.value)}>
      <option value="">Not set</option>
      {DAYS.map((day) => (
        <option key={day} value={day}>
          {day}
        </option>
      ))}
    </select>
  );
}

export function CreditCards({
  cards,
  selectedId,
  onSelect,
  onPay,
  onAdvance,
  onChanged,
}: {
  cards: Account[];
  selectedId: string;
  onSelect: (id: string) => void;
  onPay: (card: Account) => void;
  onAdvance: (card: Account) => void;
  onChanged: (select?: string) => Promise<void>;
}) {
  const [draft, setDraft] = useState<CardDraft | null>(null);
  const [refund, setRefund] = useState<RefundDraft | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const card = cards.find((row) => row.id === selectedId) ?? null;
  const info = card?.card;

  function open(existing?: Account) {
    setError("");
    setDraft(
      existing
        ? {
            id: existing.id,
            name: existing.name,
            opening: existing.openingCents ? paiseToInput(existing.openingCents) : "",
            limit: existing.card?.limitCents ? paiseToInput(existing.card.limitCents) : "",
            statementDay: existing.card?.statementDay ? String(existing.card.statementDay) : "",
            dueDay: existing.card?.dueDay ? String(existing.card.dueDay) : "",
          }
        : { id: null, name: "", opening: "", limit: "", statementDay: "", dueDay: "" },
    );
  }

  function change(patch: Partial<CardDraft>) {
    setDraft((current) => (current ? { ...current, ...patch } : current));
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    if (!draft) return;
    setSaving(true);
    setError("");
    try {
      const saved = await api<{ id: string }>(draft.id ? `/api/cards/${draft.id}` : "/api/cards", {
        method: draft.id ? "PATCH" : "POST",
        body: JSON.stringify(draft),
      });
      setDraft(null);
      await onChanged(saved.id);
    } catch (err) {
      setError(errorMessage(err, "Could not save that card."));
    } finally {
      setSaving(false);
    }
  }

  async function remove() {
    if (!draft?.id) return;
    if (!(await askConfirm({ title: "Remove credit card", message: `Remove ${draft.name}?`, confirmLabel: "Remove", danger: true }))) return;
    setSaving(true);
    setError("");
    try {
      await api(`/api/cards/${draft.id}`, { method: "DELETE" });
      setDraft(null);
      await onChanged("cash");
    } catch (err) {
      setError(errorMessage(err, "Could not remove that card."));
    } finally {
      setSaving(false);
    }
  }

  async function saveRefund(event: FormEvent) {
    event.preventDefault();
    if (!refund || !card) return;
    setSaving(true);
    setError("");
    try {
      const name = `Card ${refund.kind.toLowerCase()}`;
      const { components } = await api<{ components: NamedOption[] }>("/api/revenue-components");
      const component =
        components.find((row) => row.name.toLowerCase() === name.toLowerCase()) ??
        (await api<NamedOption>("/api/revenue-components", { method: "POST", body: JSON.stringify({ name }) }));
      await api("/api/revenues", {
        method: "POST",
        body: JSON.stringify({ amount: refund.amount, receivedOn: refund.on, note: refund.note, componentId: component.id, paymentMethodId: CARD_METHOD, accountId: card.id }),
      });
      setRefund(null);
      await onChanged();
    } catch (err) {
      setError(errorMessage(err, "Could not save that."));
    } finally {
      setSaving(false);
    }
  }

  const owed = card ? owedOn(card) : 0;
  const limit = info?.limitCents ?? null;
  const cycle = info?.cycle ?? null;

  return (
    <section className="credit-cards" aria-label="Credit cards">
      <header className="credit-cards-head">
        <h2>Credit cards</h2>
        <Button size="small" onClick={() => open()}>
          <Icon name="plus" /> Add card
        </Button>
      </header>
      {cards.length === 0 ? <p className="quiet">Add a card to track what you spend on it and pay off later.</p> : null}
      {cards.length > 0 ? (
        <div className="account-cards">
          {cards.map((row) => (
            <button
              key={row.id}
              data-account={row.id}
              type="button"
              className={row.id === selectedId ? "account-card credit on" : "account-card credit"}
              aria-pressed={row.id === selectedId}
              onClick={() => onSelect(row.id)}
            >
              <span>
                <Icon name="card" /> {row.name}
              </span>
              <strong className={owedOn(row) > 0 ? "out" : undefined}>{money(Math.abs(row.balanceCents))}</strong>
              <small>{row.balanceCents > 0 ? "credit" : "owed"}</small>
            </button>
          ))}
        </div>
      ) : null}

      {card ? (
        <div className="credit-panel">
          {limit != null ? (
            <div className="credit-limit">
              <i className="worth-share-track" aria-hidden="true">
                <i className={owed > limit ? "over" : "used"} style={{ width: `${Math.min(100, (owed / limit) * 100)}%` }} />
              </i>
              <span>
                {owed > limit ? `${money(owed - limit)} over the limit` : `${money(limit - owed)} available`} of {money(limit)}
              </span>
            </div>
          ) : null}
          {cycle ? (
            <p className="credit-due">
              <Icon name="calendar" />
              <span>
                {cycle.dueCents > 0
                  ? `${money(cycle.dueCents)} ${dueText(cycle.daysLeft)} · ${formatDateShort(cycle.dueOn)}${cycle.statementOn ? ` · statement ${formatDateShort(cycle.statementOn)}` : ""}`
                  : `Nothing due on ${formatDateShort(cycle.dueOn)}`}
              </span>
            </p>
          ) : null}
          <div className="credit-actions">
            <Button tone="primary" size="small" onClick={() => onPay(card)}>
              Pay card
            </Button>
            <Button
              size="small"
              onClick={() => {
                setError("");
                setRefund({ kind: "Refund", amount: "", on: todayISO(), note: "" });
              }}
            >
              Refund or cashback
            </Button>
            <Button size="small" onClick={() => onAdvance(card)}>
              Cash advance
            </Button>
            <button type="button" className="icon-btn" aria-label={`Edit ${card.name}`} title="Edit card" onClick={() => open(card)}>
              <Icon name="pencil" />
            </button>
          </div>
        </div>
      ) : null}

      <BottomSheet open={Boolean(draft)} title={draft?.id ? "Edit credit card" : "Add credit card"} onClose={() => setDraft(null)}>
        {draft ? (
          <form className="stack" onSubmit={(event) => void save(event)}>
            {error ? <Banner tone="error">{error}</Banner> : null}
            <Field label="Card name">
              <input required minLength={2} maxLength={40} placeholder="e.g. HDFC Regalia" value={draft.name} onChange={(event) => change({ name: event.target.value })} />
            </Field>
            <Field label="Already owed (₹)">
              <RupeeInput value={draft.opening} onChange={(value) => change({ opening: value })} placeholder="0" />
            </Field>
            <p className="quiet credit-hint">What you owed before you started recording purchases on this card.</p>
            <Field label="Credit limit (₹, optional)">
              <RupeeInput value={draft.limit} onChange={(value) => change({ limit: value })} placeholder="Optional" />
            </Field>
            <div className="credit-days">
              <Field label="Statement day">
                <DaySelect value={draft.statementDay} onChange={(value) => change({ statementDay: value })} />
              </Field>
              <Field label="Payment due day">
                <DaySelect value={draft.dueDay} onChange={(value) => change({ dueDay: value })} />
              </Field>
            </div>
            {draft.id ? (
              <Button tone="danger" size="small" disabled={saving} onClick={() => void remove()}>
                <Icon name="trash" /> Remove card
              </Button>
            ) : null}
            <SheetActions saving={saving} onCancel={() => setDraft(null)} actionLabel="Save card" actionIcon="check" />
          </form>
        ) : null}
      </BottomSheet>

      <BottomSheet open={Boolean(refund)} title={`Refund or cashback${card ? ` · ${card.name}` : ""}`} onClose={() => setRefund(null)}>
        {refund ? (
          <form className="stack" onSubmit={(event) => void saveRefund(event)}>
            {error ? <Banner tone="error">{error}</Banner> : null}
            <Field label="Kind">
              <select value={refund.kind} onChange={(event) => setRefund({ ...refund, kind: event.target.value as RefundDraft["kind"] })}>
                <option>Refund</option>
                <option>Cashback</option>
              </select>
            </Field>
            <Field label="Amount (₹)">
              <RupeeInput required value={refund.amount} onChange={(value) => setRefund({ ...refund, amount: value })} />
            </Field>
            <Field label="Date">
              <IndianDateInput label="Date" required value={refund.on} onChange={(value) => setRefund({ ...refund, on: value })} />
            </Field>
            <Field label="Note (optional)">
              <input maxLength={240} value={refund.note} onChange={(event) => setRefund({ ...refund, note: event.target.value })} />
            </Field>
            <p className="quiet credit-hint">This lowers what you owe and is listed under Revenue.</p>
            <SheetActions saving={saving} onCancel={() => setRefund(null)} actionLabel="Save" actionIcon="check" />
          </form>
        ) : null}
      </BottomSheet>
    </section>
  );
}

import { useMemo, useState, type FormEvent } from "react";
import { api, errorMessage } from "../api";
import { Banner, Boot, BottomSheet, Button, Field, Icon, IndianDateInput, PageHeader, RupeeInput, TextButton, useTitle } from "../components/ui";
import { formatDateShort, money, paiseToInput, todayISO } from "../format";
import { useLoad } from "../useLoad";

type Repayment = {
  id: string;
  paidOn: string;
  amountCents: number;
  note: string;
};

type Receivable = {
  id: string;
  personName: string;
  lentOn: string;
  dueOn: string | null;
  amountCents: number;
  paidCents: number;
  remainingCents: number;
  settled: boolean;
  note: string;
  payments: Repayment[];
};

type ReceivablePage = {
  today: string;
  totalLentCents: number;
  totalRepaidCents: number;
  totalOwedCents: number;
  openCount: number;
  entries: Receivable[];
};

type Filter = "open" | "settled" | "all";

export function Receivables() {
  const { data, error, loading, reload } = useLoad(() => api<ReceivablePage>("/api/receivables"));
  const [filter, setFilter] = useState<Filter>("open");

  const [sheetOpen, setSheetOpen] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const [personName, setPersonName] = useState("");
  const [lentOn, setLentOn] = useState(todayISO);
  const [dueOn, setDueOn] = useState("");
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState("");

  const [paying, setPaying] = useState<Receivable | null>(null);
  const [paidOn, setPaidOn] = useState(todayISO);
  const [payAmount, setPayAmount] = useState("");
  const [payNote, setPayNote] = useState("");
  const [paySaving, setPaySaving] = useState(false);
  const [payError, setPayError] = useState("");

  useTitle("Owed to me · myHome");

  const entries = data?.entries ?? [];
  const today = data?.today ?? todayISO();

  const visible = useMemo(() => {
    if (filter === "open") return entries.filter((row) => !row.settled);
    if (filter === "settled") return entries.filter((row) => row.settled);
    return entries;
  }, [entries, filter]);

  function resetForm() {
    setSheetOpen(false);
    setEditing(null);
    setPersonName("");
    setLentOn(todayISO());
    setDueOn("");
    setAmount("");
    setNote("");
    setFormError("");
  }

  function beginAdd() {
    resetForm();
    setSheetOpen(true);
  }

  function beginEdit(entry: Receivable) {
    setEditing(entry.id);
    setPersonName(entry.personName);
    setLentOn(entry.lentOn);
    setDueOn(entry.dueOn ?? "");
    setAmount(paiseToInput(entry.amountCents));
    setNote(entry.note);
    setFormError("");
    setSheetOpen(true);
  }

  function beginPayment(entry: Receivable) {
    setPaying(entry);
    setPaidOn(todayISO());
    setPayAmount(paiseToInput(entry.remainingCents));
    setPayNote("");
    setPayError("");
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setFormError("");
    try {
      await api(editing ? `/api/receivables/${editing}` : "/api/receivables", {
        method: editing ? "PATCH" : "POST",
        body: JSON.stringify({ personName, lentOn, dueOn, amount, note }),
      });
      resetForm();
      await reload();
    } catch (err) {
      setFormError(errorMessage(err, "Could not save that entry."));
    } finally {
      setSaving(false);
    }
  }

  async function onSubmitPayment(event: FormEvent) {
    event.preventDefault();
    if (!paying) return;
    setPaySaving(true);
    setPayError("");
    try {
      await api(`/api/receivables/${paying.id}/payments`, {
        method: "POST",
        body: JSON.stringify({ paidOn, amount: payAmount, note: payNote }),
      });
      setPaying(null);
      await reload();
    } catch (err) {
      setPayError(errorMessage(err, "Could not record that repayment."));
    } finally {
      setPaySaving(false);
    }
  }

  async function removeEntry(entry: Receivable) {
    if (!window.confirm(`Delete “${entry.personName}” (${money(entry.amountCents)}) and its repayment history?`)) return;
    try {
      await api(`/api/receivables/${entry.id}`, { method: "DELETE" });
      await reload();
    } catch (err) {
      window.alert(errorMessage(err, "Could not delete that entry."));
    }
  }

  async function removePayment(entry: Receivable, payment: Repayment) {
    if (!window.confirm(`Remove repayment of ${money(payment.amountCents)} from ${entry.personName}?`)) return;
    try {
      await api(`/api/receivables/${entry.id}/payments/${payment.id}`, { method: "DELETE" });
      await reload();
    } catch (err) {
      window.alert(errorMessage(err, "Could not remove that repayment."));
    }
  }

  return (
    <div className="page">
      <PageHeader
        title="Owed to me"
        lede="Money people owe you. Track partial repayments without mixing them into expenses or monthly revenue."
        actions={
          <Button tone="primary" onClick={beginAdd}>
            <Icon name="plus" /> Add person
          </Button>
        }
      />

      {error ? (
        <div className="stack">
          <Banner tone="error">{error}</Banner>
          <Button onClick={() => void reload()}>Try again</Button>
        </div>
      ) : null}

      {loading && !data ? <Boot inline label="Loading…" /> : null}

      {data ? (
        <>
          <section className="receivable-stats" aria-label="Receivables summary">
            <div className="receivable-stat">
              <span>Still owed</span>
              <strong className={data.totalOwedCents > 0 ? "out" : "in"}>{money(data.totalOwedCents)}</strong>
              <small>{data.openCount} open</small>
            </div>
            <div className="receivable-stat">
              <span>Total lent</span>
              <strong>{money(data.totalLentCents)}</strong>
            </div>
            <div className="receivable-stat">
              <span>Repaid</span>
              <strong className="in">{money(data.totalRepaidCents)}</strong>
            </div>
          </section>

          <div className="report-menu" role="tablist" aria-label="Filter entries">
            <Button pressed={filter === "open"} onClick={() => setFilter("open")}>
              Open ({entries.filter((r) => !r.settled).length})
            </Button>
            <Button pressed={filter === "settled"} onClick={() => setFilter("settled")}>
              Settled ({entries.filter((r) => r.settled).length})
            </Button>
            <Button pressed={filter === "all"} onClick={() => setFilter("all")}>
              All ({entries.length})
            </Button>
          </div>

          {visible.length === 0 ? (
            <p className="empty">
              {filter === "open"
                ? "Nobody owes you right now."
                : filter === "settled"
                  ? "No settled entries yet."
                  : "No entries yet. Tap Add person to record money owed to you."}
            </p>
          ) : (
            <ul className="receivable-list">
              {visible.map((entry) => {
                const pct = entry.amountCents > 0 ? Math.min(100, Math.round((entry.paidCents / entry.amountCents) * 100)) : 0;
                const overdue = !entry.settled && entry.dueOn && entry.dueOn < today;
                return (
                  <li key={entry.id} className={entry.settled ? "receivable-card settled" : "receivable-card"}>
                    <div className="receivable-head">
                      <div>
                        <h3>{entry.personName}</h3>
                        <p className="receivable-meta">
                          Lent {formatDateShort(entry.lentOn)}
                          {entry.dueOn ? (
                            <span className={overdue ? "receivable-due overdue" : "receivable-due"}>
                              {" "}· Due {formatDateShort(entry.dueOn)}
                            </span>
                          ) : null}
                        </p>
                      </div>
                      <div className="receivable-amt">
                        <strong className={entry.settled ? "in" : "out"}>
                          {entry.settled ? "Settled" : money(entry.remainingCents)}
                        </strong>
                        <small>
                          Lent {money(entry.amountCents)}
                          {entry.paidCents > 0 ? ` · Repaid ${money(entry.paidCents)}` : ""}
                        </small>
                      </div>
                    </div>

                    {entry.note ? <p className="receivable-note">{entry.note}</p> : null}

                    <div className="receivable-bar" aria-hidden="true">
                      <i style={{ width: `${pct}%` }} />
                    </div>

                    {entry.payments.length > 0 ? (
                      <ul className="receivable-payments">
                        {entry.payments.map((payment) => (
                          <li key={payment.id}>
                            <span>
                              {formatDateShort(payment.paidOn)}
                              {payment.note ? ` · ${payment.note}` : ""}
                            </span>
                            <span className="receivable-pay-right">
                              <b className="in">+{money(payment.amountCents)}</b>
                              <TextButton onClick={() => void removePayment(entry, payment)}>Remove</TextButton>
                            </span>
                          </li>
                        ))}
                      </ul>
                    ) : null}

                    <div className="receivable-actions">
                      {!entry.settled ? (
                        <Button tone="primary" onClick={() => beginPayment(entry)}>
                          Record repayment
                        </Button>
                      ) : null}
                      <Button onClick={() => beginEdit(entry)}>Edit</Button>
                      <TextButton onClick={() => void removeEntry(entry)}>Delete</TextButton>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </>
      ) : null}

      <BottomSheet open={sheetOpen} title={editing ? "Edit entry" : "Money owed to me"} onClose={resetForm}>
        <form className="stack" onSubmit={(event) => void onSubmit(event)}>
          {formError ? <Banner tone="error">{formError}</Banner> : null}
          <Field label="Person name">
            <input
              required
              minLength={2}
              maxLength={80}
              placeholder="e.g. Ravi"
              value={personName}
              onChange={(event) => setPersonName(event.target.value)}
            />
          </Field>
          <Field label="Amount (₹)">
            <RupeeInput required value={amount} onChange={setAmount} />
          </Field>
          <div className="row-two">
            <Field label="Lent on">
              <IndianDateInput required value={lentOn} onChange={setLentOn} />
            </Field>
            <Field label="Due date (optional)">
              <IndianDateInput value={dueOn} onChange={setDueOn} />
            </Field>
          </div>
          <Field label="Note (optional)">
            <input
              maxLength={240}
              placeholder="Reason or payment details"
              value={note}
              onChange={(event) => setNote(event.target.value)}
            />
          </Field>
          <div className="sheet-actions">
            <Button type="button" onClick={resetForm}>
              Cancel
            </Button>
            <Button tone="primary" type="submit" disabled={saving}>
              {saving ? "Saving…" : editing ? "Save changes" : "Add entry"}
            </Button>
          </div>
        </form>
      </BottomSheet>

      <BottomSheet
        open={Boolean(paying)}
        title={paying ? `Repayment from ${paying.personName}` : "Record repayment"}
        onClose={() => setPaying(null)}
      >
        <form className="stack" onSubmit={(event) => void onSubmitPayment(event)}>
          {payError ? <Banner tone="error">{payError}</Banner> : null}
          {paying ? (
            <p className="quiet">Remaining balance: {money(paying.remainingCents)}</p>
          ) : null}
          <Field label="Repayment amount (₹)">
            <RupeeInput required value={payAmount} onChange={setPayAmount} />
          </Field>
          <Field label="Received on">
            <IndianDateInput required value={paidOn} onChange={setPaidOn} />
          </Field>
          <Field label="Note (optional)">
            <input
              maxLength={240}
              placeholder="e.g. UPI / Cash"
              value={payNote}
              onChange={(event) => setPayNote(event.target.value)}
            />
          </Field>
          <div className="sheet-actions">
            <Button type="button" onClick={() => setPaying(null)}>
              Cancel
            </Button>
            <Button tone="primary" type="submit" disabled={paySaving}>
              {paySaving ? "Saving…" : "Save repayment"}
            </Button>
          </div>
        </form>
      </BottomSheet>
    </div>
  );
}

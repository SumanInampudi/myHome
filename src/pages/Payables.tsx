import { useMemo, useState, type FormEvent } from "react";
import { api, errorMessage } from "../api";
import { Banner, Boot, BottomSheet, Button, Field, Icon, IndianDateInput, PageHeader, RupeeInput, useTitle } from "../components/ui";
import { formatDateShort, money, paiseToInput, todayISO } from "../format";
import { useLoad } from "../useLoad";

type Payment = { id: string; paidOn: string; amountCents: number; note: string };

type Payable = {
  id: string;
  personName: string;
  borrowedOn: string;
  dueOn: string | null;
  amountCents: number;
  paidCents: number;
  remainingCents: number;
  settled: boolean;
  locked: boolean;
  note: string;
  payments: Payment[];
};

type PayablePage = {
  totalOweCents: number;
  totalBorrowedCents: number;
  totalRepaidCents: number;
  openCount: number;
  entries: Payable[];
};

export function Payables() {
  const { data, error, loading, reload } = useLoad(() => api<PayablePage>("/api/payables"));
  const [filter, setFilter] = useState<"open" | "settled" | "all">("open");
  const [sheet, setSheet] = useState<"form" | "pay" | null>(null);
  const [editing, setEditing] = useState<Payable | null>(null);
  const [personName, setPersonName] = useState("");
  const [borrowedOn, setBorrowedOn] = useState(todayISO);
  const [dueOn, setDueOn] = useState("");
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [paying, setPaying] = useState<Payable | null>(null);
  const [paidOn, setPaidOn] = useState(todayISO);
  const [payAmount, setPayAmount] = useState("");
  const [payNote, setPayNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState("");
  useTitle("I owe · myHome");

  const entries = data?.entries ?? [];
  const visible = useMemo(() => {
    if (filter === "open") return entries.filter((row) => !row.settled);
    if (filter === "settled") return entries.filter((row) => row.settled);
    return entries;
  }, [entries, filter]);

  function beginAdd() {
    setEditing(null);
    setPersonName("");
    setBorrowedOn(todayISO());
    setDueOn("");
    setAmount("");
    setNote("");
    setFormError("");
    setSheet("form");
  }

  function beginEdit(entry: Payable) {
    if (entry.locked) return;
    setEditing(entry);
    setPersonName(entry.personName);
    setBorrowedOn(entry.borrowedOn);
    setDueOn(entry.dueOn ?? "");
    setAmount(paiseToInput(entry.amountCents));
    setNote(entry.note);
    setFormError("");
    setSheet("form");
  }

  function beginPay(entry: Payable) {
    setPaying(entry);
    setPaidOn(todayISO());
    setPayAmount(paiseToInput(entry.remainingCents));
    setPayNote("");
    setFormError("");
    setSheet("pay");
  }

  async function saveForm(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setFormError("");
    try {
      await api(editing ? `/api/payables/${editing.id}` : "/api/payables", {
        method: editing ? "PATCH" : "POST",
        body: JSON.stringify({ personName, borrowedOn, dueOn, amount, note }),
      });
      setSheet(null);
      await reload();
    } catch (err) {
      setFormError(errorMessage(err, "Could not save that entry."));
    } finally {
      setSaving(false);
    }
  }

  async function savePay(event: FormEvent) {
    event.preventDefault();
    if (!paying) return;
    setSaving(true);
    setFormError("");
    try {
      await api(`/api/payables/${paying.id}/payments`, {
        method: "POST",
        body: JSON.stringify({ paidOn, amount: payAmount, note: payNote }),
      });
      setSheet(null);
      await reload();
    } catch (err) {
      setFormError(errorMessage(err, "Could not record that payment."));
    } finally {
      setSaving(false);
    }
  }

  async function lockEntry(entry: Payable) {
    if (!window.confirm(`Lock ${entry.personName}'s entry? It cannot be changed after that.`)) return;
    try {
      await api(`/api/payables/${entry.id}/lock`, { method: "POST", body: "{}" });
      await reload();
    } catch (err) {
      window.alert(errorMessage(err, "Could not lock that entry."));
    }
  }

  return (
    <div className="page">
      <PageHeader
        title="I owe"
        lede="Money you owe other people. This is kept separate from the bank, cash, and what friends owe you."
        action={
          <Button tone="primary" className="icon-only-btn" onClick={beginAdd} aria-label="Add person" title="Add person">
            <Icon name="plus" />
          </Button>
        }
      />
      {error ? <Banner tone="error">{error}</Banner> : null}
      {loading && !data ? <Boot inline label="Loading…" /> : null}
      {data ? (
        <>
          <section className="receivable-stats" aria-label="I owe summary">
            <div className="receivable-stat accent-owed">
              <span className="receivable-stat-label"><Icon name="cash" /> Still owe</span>
              <strong className="out">{money(data.totalOweCents)}</strong>
              <small>{data.openCount} open</small>
            </div>
            <div className="receivable-stat accent-lent">
              <span className="receivable-stat-label"><Icon name="history" /> Borrowed</span>
              <strong>{money(data.totalBorrowedCents)}</strong>
            </div>
            <div className="receivable-stat accent-repaid">
              <span className="receivable-stat-label"><Icon name="check" /> Repaid</span>
              <strong className="in">{money(data.totalRepaidCents)}</strong>
            </div>
          </section>
          <div className="report-menu" role="tablist" aria-label="Filter entries">
            <Button pressed={filter === "open"} onClick={() => setFilter("open")}>Open</Button>
            <Button pressed={filter === "settled"} onClick={() => setFilter("settled")}>Settled</Button>
            <Button pressed={filter === "all"} onClick={() => setFilter("all")}>All</Button>
          </div>
          {visible.length === 0 ? (
            <p className="empty">Nothing recorded here yet.</p>
          ) : (
            <ul className="receivable-phone-list">
              {visible.map((entry) => (
                <li key={entry.id} className="receivable-card">
                  <div className="receivable-head">
                    <div>
                      <div className="receivable-name-row">
                        <h3>{entry.personName}</h3>
                        {entry.locked ? <span className="receivable-pill locked"><Icon name="lock" /> Locked</span> : null}
                        {entry.settled ? <span className="receivable-pill settled"><Icon name="check" /> Settled</span> : null}
                      </div>
                      <p className="receivable-meta">
                        <Icon name="calendar" /> {formatDateShort(entry.borrowedOn)}
                        {entry.dueOn ? ` · Due ${formatDateShort(entry.dueOn)}` : ""}
                      </p>
                    </div>
                    <div className="receivable-amt">
                      <strong className={entry.settled ? "in" : "out"}>{money(entry.settled ? entry.amountCents : entry.remainingCents)}</strong>
                      <small>{entry.settled ? "Settled" : `of ${money(entry.amountCents)}`}</small>
                    </div>
                  </div>
                  {entry.note ? <p className="receivable-note">{entry.note}</p> : null}
                  {entry.payments.length > 0 ? (
                    <ul className="receivable-payments">
                      {entry.payments.map((payment) => (
                        <li key={payment.id}>
                          <span className="receivable-pay-date"><Icon name="check" /> {formatDateShort(payment.paidOn)}</span>
                          <b className="in">{money(payment.amountCents)}</b>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                  <div className="receivable-actions">
                    {!entry.settled ? (
                      <Button tone="primary" className="icon-only-btn" onClick={() => beginPay(entry)} aria-label="Record payment" title="Record payment">
                        <Icon name="cash" />
                      </Button>
                    ) : null}
                    {!entry.locked ? (
                      <>
                        <Button className="icon-only-btn" onClick={() => beginEdit(entry)} aria-label="Edit" title="Edit"><Icon name="pencil" /></Button>
                        <Button className="icon-only-btn" onClick={() => void lockEntry(entry)} aria-label="Lock" title="Lock"><Icon name="lock" /></Button>
                      </>
                    ) : null}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </>
      ) : null}

      <BottomSheet open={sheet === "form"} title={editing ? "Edit" : "I owe"} onClose={() => setSheet(null)}>
        <form className="stack" onSubmit={(event) => void saveForm(event)}>
          {formError ? <Banner tone="error">{formError}</Banner> : null}
          <Field label="Person name">
            <input required minLength={2} maxLength={80} value={personName} onChange={(event) => setPersonName(event.target.value)} />
          </Field>
          <Field label="Amount (₹)">
            <RupeeInput required value={amount} onChange={setAmount} />
          </Field>
          <Field label="Borrowed on">
            <IndianDateInput label="Borrowed on" required value={borrowedOn} onChange={setBorrowedOn} />
          </Field>
          <Field label="Due date (optional)">
            <IndianDateInput label="Due date" value={dueOn} onChange={setDueOn} />
          </Field>
          <Field label="Note (optional)">
            <input maxLength={240} value={note} onChange={(event) => setNote(event.target.value)} />
          </Field>
          <div className="sheet-actions">
            <Button type="button" onClick={() => setSheet(null)}>Cancel</Button>
            <Button tone="primary" type="submit" disabled={saving}>{saving ? "Saving…" : "Save"}</Button>
          </div>
        </form>
      </BottomSheet>

      <BottomSheet open={sheet === "pay"} title={paying ? `Paid ${paying.personName}` : "Record payment"} onClose={() => setSheet(null)}>
        <form className="stack" onSubmit={(event) => void savePay(event)}>
          {formError ? <Banner tone="error">{formError}</Banner> : null}
          <Field label="Amount paid (₹)">
            <RupeeInput required value={payAmount} onChange={setPayAmount} />
          </Field>
          <Field label="Paid on">
            <IndianDateInput label="Paid on" required value={paidOn} onChange={setPaidOn} />
          </Field>
          <Field label="Note (optional)">
            <input maxLength={240} value={payNote} onChange={(event) => setPayNote(event.target.value)} />
          </Field>
          <div className="sheet-actions">
            <Button type="button" onClick={() => setSheet(null)}>Cancel</Button>
            <Button tone="primary" type="submit" disabled={saving}>{saving ? "Saving…" : "Save payment"}</Button>
          </div>
        </form>
      </BottomSheet>
    </div>
  );
}

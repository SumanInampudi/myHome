import { useMemo, useState, type FormEvent } from "react";
import { api, errorMessage } from "../api";
import { Banner, Boot, BottomSheet, Button, Field, Icon, IndianDateInput, PageHeader, RupeeInput, useTitle } from "../components/ui";
import { formatDateShort, money, paiseToInput, todayISO } from "../format";
import { useLoad } from "../useLoad";

type Payment = {
  id: string;
  paidOn: string;
  amountCents: number;
  interestCents: number;
  paidFrom: "bank" | "cash";
  note: string;
};

type Payable = {
  id: string;
  personName: string;
  borrowedOn: string;
  dueOn: string | null;
  amountCents: number;
  interestRateMonthly: number;
  receivedAs: "bank" | "cash";
  paidCents: number;
  remainingCents: number;
  accruedCents: number;
  dueCents: number;
  settled: boolean;
  locked: boolean;
  note: string;
  payments: Payment[];
};

type PayablePage = {
  today: string;
  totalDueCents: number;
  totalBorrowedCents: number;
  totalRepaidCents: number;
  openCount: number;
  entries: Payable[];
};

function daysBetween(fromIso: string, toIso: string): number {
  const from = Date.parse(`${fromIso}T00:00:00Z`);
  const to = Date.parse(`${toIso}T00:00:00Z`);
  if (!Number.isFinite(from) || !Number.isFinite(to)) return 0;
  return Math.max(0, Math.round((to - from) / 86_400_000));
}

function accruedOn(entry: Payable, asOf: string): number {
  if (entry.settled || entry.interestRateMonthly <= 0 || entry.remainingCents <= 0) return 0;
  const lastInterest = entry.payments.find((payment) => payment.interestCents > 0);
  const since = lastInterest ? lastInterest.paidOn : entry.borrowedOn;
  const days = daysBetween(since, asOf);
  return Math.round((entry.remainingCents * entry.interestRateMonthly * days) / (100 * 30));
}

export function Payables() {
  const { data, error, loading, reload } = useLoad(() => api<PayablePage>("/api/payables"));
  const [filter, setFilter] = useState<"open" | "settled" | "all">("open");
  const [sheet, setSheet] = useState<"form" | "pay" | null>(null);
  const [editing, setEditing] = useState<Payable | null>(null);
  const [personName, setPersonName] = useState("");
  const [borrowedOn, setBorrowedOn] = useState(todayISO);
  const [dueOn, setDueOn] = useState("");
  const [amount, setAmount] = useState("");
  const [receivedAs, setReceivedAs] = useState<"bank" | "cash">("bank");
  const [hasInterest, setHasInterest] = useState(false);
  const [interestRate, setInterestRate] = useState("");
  const [note, setNote] = useState("");
  const [paying, setPaying] = useState<Payable | null>(null);
  const [paidOn, setPaidOn] = useState(todayISO);
  const [payAmount, setPayAmount] = useState("");
  const [payInterest, setPayInterest] = useState("");
  const [paidFrom, setPaidFrom] = useState<"bank" | "cash">("bank");
  const [payNote, setPayNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState("");
  useTitle("I owe · My Pocket");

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
    setReceivedAs("bank");
    setHasInterest(false);
    setInterestRate("");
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
    setReceivedAs(entry.receivedAs);
    setHasInterest(entry.interestRateMonthly > 0);
    setInterestRate(entry.interestRateMonthly > 0 ? String(entry.interestRateMonthly) : "");
    setNote(entry.note);
    setFormError("");
    setSheet("form");
  }

  function beginPay(entry: Payable) {
    const asOf = todayISO();
    const interest = accruedOn(entry, asOf);
    setPaying(entry);
    setPaidOn(asOf);
    setPayAmount(paiseToInput(entry.remainingCents));
    setPayInterest(interest > 0 ? paiseToInput(interest) : "");
    setPaidFrom("bank");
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
        body: JSON.stringify({
          personName,
          borrowedOn,
          dueOn,
          amount,
          receivedAs,
          interestRateMonthly: hasInterest ? interestRate : 0,
          note,
        }),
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
        body: JSON.stringify({ paidOn, amount: payAmount, interest: payInterest, paidFrom, note: payNote }),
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
        lede="Money you borrowed. The amount received is added to bank or cash. Repaying principal and interest comes back out of the pocket you choose."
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
              <span className="receivable-stat-label"><Icon name="cash" /> To pay</span>
              <strong className="out">{money(data.totalDueCents)}</strong>
              <small>{data.openCount} open, including interest</small>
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
                        {entry.interestRateMonthly > 0 ? <span className="receivable-pill progress">{entry.interestRateMonthly}₹/mo</span> : null}
                        {entry.locked ? <span className="receivable-pill locked"><Icon name="lock" /> Locked</span> : null}
                        {entry.settled ? <span className="receivable-pill settled"><Icon name="check" /> Settled</span> : null}
                      </div>
                      <p className="receivable-meta">
                        <Icon name="calendar" /> {formatDateShort(entry.borrowedOn)} · {entry.receivedAs === "cash" ? "Cash" : "Bank"}
                        {entry.dueOn ? ` · Due ${formatDateShort(entry.dueOn)}` : ""}
                      </p>
                    </div>
                    <div className="receivable-amt">
                      <strong className={entry.settled ? "in" : "out"}>{money(entry.settled ? entry.amountCents : entry.dueCents)}</strong>
                      <small>{entry.settled ? "Settled" : entry.accruedCents > 0 ? `incl. ${money(entry.accruedCents)} interest` : `of ${money(entry.amountCents)}`}</small>
                    </div>
                  </div>
                  {!entry.settled && entry.interestRateMonthly > 0 ? (
                    <p className="receivable-note">
                      Interest so far {money(entry.accruedCents)} at {entry.interestRateMonthly}₹ per ₹100 a month.
                    </p>
                  ) : null}
                  {entry.note ? <p className="receivable-note">{entry.note}</p> : null}
                  {entry.payments.length > 0 ? (
                    <ul className="receivable-payments">
                      {entry.payments.map((payment) => (
                        <li key={payment.id}>
                          <span className="receivable-pay-date">
                            <Icon name="check" /> {formatDateShort(payment.paidOn)} · {payment.paidFrom === "cash" ? "Cash" : "Bank"}
                          </span>
                          <b className="out">
                            {money(payment.amountCents)}
                            {payment.interestCents > 0 ? ` + ${money(payment.interestCents)} int.` : ""}
                          </b>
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
          <Field label="Received as">
            <select value={receivedAs} onChange={(event) => setReceivedAs(event.target.value === "cash" ? "cash" : "bank")}>
              <option value="bank">Bank</option>
              <option value="cash">Cash</option>
            </select>
          </Field>
          <Field label="Borrowed on">
            <IndianDateInput label="Borrowed on" required value={borrowedOn} onChange={setBorrowedOn} />
          </Field>
          <Field label="Due date (optional)">
            <IndianDateInput label="Due date" value={dueOn} onChange={setDueOn} />
          </Field>
          <label className="check-row">
            <input type="checkbox" checked={hasInterest} onChange={(event) => setHasInterest(event.target.checked)} />
            <span>Is this for interest?</span>
          </label>
          {hasInterest ? (
            <Field label="Interest rate (₹ per ₹100 / month)">
              <input type="number" step="0.05" min="0" max="50" required placeholder="e.g. 1" value={interestRate} onChange={(event) => setInterestRate(event.target.value)} />
            </Field>
          ) : null}
          <Field label="Note (optional)">
            <input maxLength={240} value={note} onChange={(event) => setNote(event.target.value)} />
          </Field>
          <div className="sheet-actions">
            <Button type="button" onClick={() => setSheet(null)}>Cancel</Button>
            <Button tone="primary" type="submit" disabled={saving}>{saving ? "Saving…" : "Save"}</Button>
          </div>
        </form>
      </BottomSheet>

      <BottomSheet open={sheet === "pay"} title={paying ? `Pay ${paying.personName}` : "Record payment"} onClose={() => setSheet(null)}>
        <form className="stack" onSubmit={(event) => void savePay(event)}>
          {formError ? <Banner tone="error">{formError}</Banner> : null}
          {paying ? <p className="quiet">Principal left {money(paying.remainingCents)}. Interest is filled from the daily rate and can be changed.</p> : null}
          <Field label="Principal paid (₹)">
            <RupeeInput value={payAmount} onChange={setPayAmount} placeholder="0" />
          </Field>
          <Field label="Interest paid (₹)">
            <RupeeInput value={payInterest} onChange={setPayInterest} placeholder="0" />
          </Field>
          <Field label="Paid from">
            <select value={paidFrom} onChange={(event) => setPaidFrom(event.target.value === "cash" ? "cash" : "bank")}>
              <option value="bank">Bank</option>
              <option value="cash">Cash</option>
            </select>
          </Field>
          <Field label="Paid on">
            <IndianDateInput
              label="Paid on"
              required
              value={paidOn}
              onChange={(next) => {
                setPaidOn(next);
                if (paying) {
                  const interest = accruedOn(paying, next);
                  setPayInterest(interest > 0 ? paiseToInput(interest) : "");
                }
              }}
            />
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

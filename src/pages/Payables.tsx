import { useEffect, useMemo, useState, type FormEvent } from "react";
import { useSearchParams } from "react-router-dom";
import { accountName, AccountSelect, MAIN_BANK, type Account, type AccountList } from "../accounts";
import { api, errorMessage } from "../api";
import { askConfirm } from "../confirm";
import { ListFind } from "../components/ListFind";
import { DetailList, PeekList, PeekRow } from "../components/PeekList";
import { Banner, Boot, BottomSheet, Button, Field, Icon, IndianDateInput, PageHeader, RupeeInput, SheetActions, useTitle } from "../components/ui";
import { formatDateShort, money, moneyPlain, paiseToInput, todayISO } from "../format";
import { matchesFind } from "../listFind";
import { swipeBtn } from "../listSwipe";
import { useLoad } from "../useLoad";

type Payment = {
  id: string;
  paidOn: string;
  amountCents: number;
  interestCents: number;
  paidFrom: string;
  note: string;
};

type Payable = {
  id: string;
  personName: string;
  borrowedOn: string;
  dueOn: string | null;
  amountCents: number;
  interestRateMonthly: number;
  receivedAs: string;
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
  const { data: accountList } = useLoad(() => api<AccountList>("/api/accounts"));
  const accounts: Account[] = accountList?.accounts ?? [];
  const [filter, setFilter] = useState<"open" | "settled" | "all">("open");
  const [find, setFind] = useState("");
  const [sheet, setSheet] = useState<"form" | "pay" | null>(null);
  const [editing, setEditing] = useState<Payable | null>(null);
  const [personName, setPersonName] = useState("");
  const [borrowedOn, setBorrowedOn] = useState(todayISO);
  const [dueOn, setDueOn] = useState("");
  const [amount, setAmount] = useState("");
  const [receivedAs, setReceivedAs] = useState(MAIN_BANK);
  const [hasInterest, setHasInterest] = useState(false);
  const [interestRate, setInterestRate] = useState("");
  const [note, setNote] = useState("");
  const [paying, setPaying] = useState<Payable | null>(null);
  const [paidOn, setPaidOn] = useState(todayISO);
  const [payAmount, setPayAmount] = useState("");
  const [payInterest, setPayInterest] = useState("");
  const [paidFrom, setPaidFrom] = useState(MAIN_BANK);
  const [payNote, setPayNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState("");
  const [detailId, setDetailId] = useState<string | null>(null);

  const [focusParams, setFocusParams] = useSearchParams();
  useEffect(() => {
    const id = focusParams.get("focus");
    if (!id || !data) return;
    if (data.entries.some((entry) => entry.id === id)) {
      setFilter("all");
      setDetailId(id);
    }
    setFocusParams(
      (params) => {
        params.delete("focus");
        return params;
      },
      { replace: true },
    );
  }, [focusParams, data, setFocusParams]);
  useTitle("I owe · My Pocket");

  const entries = data?.entries ?? [];
  const detail = entries.find((entry) => entry.id === detailId) ?? null;
  const visible = useMemo(() => {
    const rows = filter === "open" ? entries.filter((row) => !row.settled) : filter === "settled" ? entries.filter((row) => row.settled) : entries;
    return rows.filter((row) => matchesFind(find, [row.personName, row.note, row.borrowedOn, row.dueOn, moneyPlain(row.amountCents), moneyPlain(row.dueCents)]));
  }, [entries, filter, find]);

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
    setPaidFrom(MAIN_BANK);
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
    if (!(await askConfirm({ title: "Lock entry", message: `Lock ${entry.personName}'s entry? It cannot be changed after that.`, confirmLabel: "Lock entry", danger: true }))) return;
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
        back="/books"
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
          {entries.length > 0 ? <ListFind value={find} onChange={setFind} placeholder="Find person, note, or amount" label="Find money you owe" /> : null}
          {visible.length === 0 ? (
            <p className="empty">{find.trim() ? "Nothing matches that find." : "Nothing recorded here yet."}</p>
          ) : (
            <PeekList swipe>
              {visible.map((entry) => (
                <PeekRow
                  key={entry.id}
                  title={entry.personName}
                  meta={`${formatDateShort(entry.borrowedOn)} · ${accountName(accounts, entry.receivedAs)}${entry.settled ? " · Settled" : ""}${entry.locked ? " · Locked" : ""}`}
                  value={money(entry.settled ? entry.amountCents : entry.dueCents)}
                  onOpen={() => setDetailId(entry.id)}
                  swipeId={`owe-${entry.id}`}
                  swipeStart={!entry.settled ? [swipeBtn("pay", "Pay", "cash", "pay", () => beginPay(entry))] : []}
                  swipeEnd={entry.locked ? [] : [swipeBtn("lock", "Lock", "lock", "lock", () => void lockEntry(entry)), swipeBtn("edit", "Edit", "pencil", "edit", () => beginEdit(entry))]}
                />
              ))}
            </PeekList>
          )}
        </>
      ) : null}

      <BottomSheet open={Boolean(detail)} title={detail?.personName ?? "I owe"} dialog onClose={() => setDetailId(null)}>
        {detail ? (
          <div className="detail-sheet">
            <DetailList
              rows={[
                { label: "Borrowed", value: money(detail.amountCents) },
                { label: "Still to pay", value: money(detail.settled ? 0 : detail.dueCents) },
                { label: "Borrowed on", value: formatDateShort(detail.borrowedOn) },
                { label: "Received as", value: accountName(accounts, detail.receivedAs) },
                { label: "Due", value: detail.dueOn ? formatDateShort(detail.dueOn) : "—" },
                { label: "Interest", value: detail.interestRateMonthly > 0 ? `${detail.interestRateMonthly}₹ per ₹100 a month · so far ${money(detail.accruedCents)}` : "None" },
                { label: "Note", value: detail.note || "—" },
                { label: "Lock", value: detail.locked ? "Locked" : "Open" },
              ]}
            />
            {detail.payments.length > 0 ? (
              <ul className="receivable-payments">
                {detail.payments.map((payment) => (
                  <li key={payment.id}>
                    <span className="receivable-pay-date">
                      <Icon name="check" /> {formatDateShort(payment.paidOn)} · {accountName(accounts, payment.paidFrom)}
                    </span>
                    <b className="out">
                      {money(payment.amountCents)}
                      {payment.interestCents > 0 ? ` + ${money(payment.interestCents)} int.` : ""}
                    </b>
                  </li>
                ))}
              </ul>
            ) : null}
            <div className="detail-actions">
              {!detail.settled ? (
                <button
                  className="icon-btn"
                  type="button"
                  aria-label="Record payment"
                  title="Record payment"
                  onClick={() => {
                    setDetailId(null);
                    beginPay(detail);
                  }}
                >
                  <Icon name="cash" />
                </button>
              ) : null}
              {!detail.locked ? (
                <>
                  <button
                    className="icon-btn"
                    type="button"
                    aria-label="Edit"
                    title="Edit"
                    onClick={() => {
                      setDetailId(null);
                      beginEdit(detail);
                    }}
                  >
                    <Icon name="pencil" />
                  </button>
                  <button className="icon-btn" type="button" aria-label="Lock" title="Lock" onClick={() => void lockEntry(detail)}>
                    <Icon name="lock" />
                  </button>
                </>
              ) : null}
            </div>
          </div>
        ) : null}
      </BottomSheet>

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
            <AccountSelect accounts={accounts} value={receivedAs} onChange={setReceivedAs} />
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
          <SheetActions saving={saving} onCancel={() => setSheet(null)} actionLabel="Save" actionIcon="check" />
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
            <AccountSelect accounts={accounts} value={paidFrom} onChange={setPaidFrom} />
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
          <SheetActions saving={saving} onCancel={() => setSheet(null)} actionLabel="Save payment" actionIcon="check" />
        </form>
      </BottomSheet>
    </div>
  );
}

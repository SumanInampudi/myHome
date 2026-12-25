import { useEffect, useMemo, useState, type FormEvent } from "react";
import { api, errorMessage } from "../api";
import { Banner, Boot, BottomSheet, Button, Field, Icon, IndianDateInput, PageHeader, RupeeInput, useTitle } from "../components/ui";
import { formatDateShort, money, paiseToInput, todayISO } from "../format";
import { useLoad } from "../useLoad";

type Repayment = {
  id: string;
  paidOn: string;
  amountCents: number;
  interestCents: number;
  note: string;
};

type Receivable = {
  id: string;
  personName: string;
  lentOn: string;
  dueOn: string | null;
  amountCents: number;
  interestRateMonthly: number;
  paidCents: number;
  interestPaidCents: number;
  remainingCents: number;
  settled: boolean;
  locked: boolean;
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

function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

function daysBetween(fromIso: string, toIso: string): number {
  const from = Date.parse(`${fromIso}T00:00:00Z`);
  const to = Date.parse(`${toIso}T00:00:00Z`);
  if (!Number.isFinite(from) || !Number.isFinite(to)) return 0;
  return Math.max(0, Math.round((to - from) / 86_400_000));
}

function calcAccrued(entry: Receivable, asOfIso: string) {
  if (entry.settled || entry.interestRateMonthly <= 0 || entry.remainingCents <= 0) {
    return { days: 0, dailyCents: 0, accruedCents: 0, since: entry.lentOn };
  }
  const lastInterestPayment = entry.payments.find((p) => p.interestCents > 0);
  const since = lastInterestPayment ? lastInterestPayment.paidOn : entry.lentOn;
  const days = daysBetween(since, asOfIso);
  const dailyCents = (entry.remainingCents * entry.interestRateMonthly) / (100 * 30);
  const accruedCents = Math.round(dailyCents * days);
  return { days, dailyCents: Math.round(dailyCents), accruedCents, since };
}

export function Receivables() {
  const { data, error, loading, reload } = useLoad(() => api<ReceivablePage>("/api/receivables"));
  const [filter, setFilter] = useState<Filter>("open");
  const [phone, setPhone] = useState(() =>
    typeof window !== "undefined" && window.matchMedia("(max-width: 720px)").matches,
  );
  const [detailId, setDetailId] = useState<string | null>(null);

  useEffect(() => {
    const mq = window.matchMedia("(max-width: 720px)");
    const onChange = () => setPhone(mq.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  const [sheetOpen, setSheetOpen] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const [personName, setPersonName] = useState("");
  const [lentOn, setLentOn] = useState(todayISO);
  const [dueOn, setDueOn] = useState("");
  const [amount, setAmount] = useState("");
  const [hasInterest, setHasInterest] = useState(false);
  const [interestRate, setInterestRate] = useState("");
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState("");

  const [paying, setPaying] = useState<Receivable | null>(null);
  const [paidOn, setPaidOn] = useState(todayISO);
  const [payAmount, setPayAmount] = useState("");
  const [payInterest, setPayInterest] = useState("");
  const [payNote, setPayNote] = useState("");
  const [paySaving, setPaySaving] = useState(false);
  const [payError, setPayError] = useState("");

  useTitle("Owed to me · My Pocket");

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
    setHasInterest(false);
    setInterestRate("");
    setNote("");
    setFormError("");
  }

  function beginAdd() {
    resetForm();
    setSheetOpen(true);
  }

  function beginEdit(entry: Receivable) {
    if (entry.locked) return;
    setEditing(entry.id);
    setPersonName(entry.personName);
    setLentOn(entry.lentOn);
    setDueOn(entry.dueOn ?? "");
    setAmount(paiseToInput(entry.amountCents));
    setHasInterest(entry.interestRateMonthly > 0);
    setInterestRate(entry.interestRateMonthly > 0 ? String(entry.interestRateMonthly) : "");
    setNote(entry.note);
    setFormError("");
    setSheetOpen(true);
  }

  function beginPayment(entry: Receivable) {
    const asOf = todayISO();
    const accrued = calcAccrued(entry, asOf);
    setPaying(entry);
    setPaidOn(asOf);
    setPayAmount(paiseToInput(entry.remainingCents));
    setPayInterest(accrued.accruedCents > 0 ? paiseToInput(accrued.accruedCents) : "");
    setPayNote("");
    setPayError("");
  }

  function onPaidOnChange(nextDate: string) {
    setPaidOn(nextDate);
    if (paying && paying.interestRateMonthly > 0) {
      const accrued = calcAccrued(paying, nextDate);
      setPayInterest(accrued.accruedCents > 0 ? paiseToInput(accrued.accruedCents) : "");
    }
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setFormError("");
    try {
      await api(editing ? `/api/receivables/${editing}` : "/api/receivables", {
        method: editing ? "PATCH" : "POST",
        body: JSON.stringify({
          personName,
          lentOn,
          dueOn,
          amount,
          interestRateMonthly: hasInterest ? interestRate : 0,
          note,
        }),
      });
      resetForm();
      await reload();
    } catch (err) {
      setFormError(errorMessage(err, "Could not save that entry."));
    } finally {
      setSaving(false);
    }
  }

  async function lockEntry(entry: Receivable) {
    if (!window.confirm(`Lock ${entry.personName}'s entry? Its name, amount, and dates can't be changed after that. Repayments can still be recorded.`)) return;
    try {
      await api(`/api/receivables/${entry.id}/lock`, { method: "POST", body: "{}" });
      await reload();
    } catch (err) {
      window.alert(errorMessage(err, "Could not lock that entry."));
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
        body: JSON.stringify({ paidOn, amount: payAmount, interest: payInterest, note: payNote }),
      });
      setPaying(null);
      await reload();
    } catch (err) {
      setPayError(errorMessage(err, "Could not record that repayment."));
    } finally {
      setPaySaving(false);
    }
  }

  const payingAccrued = paying ? calcAccrued(paying, paidOn) : null;
  const detailEntry = detailId ? entries.find((row) => row.id === detailId) ?? null : null;
  const detailAccrued = detailEntry ? calcAccrued(detailEntry, today) : null;

  return (
    <div className="page">
      <PageHeader
        title="Owed to me"
        lede="Money people owe you. Track daily interest and repayments separately from expenses and revenue."
        action={
          <Button tone="primary" className="icon-only-btn" onClick={beginAdd} aria-label="Add person" title="Add person">
            <Icon name="plus" />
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
            <div className="receivable-stat accent-owed">
              <span className="receivable-stat-label">
                <Icon name="cash" /> Still owed
              </span>
              <strong className={data.totalOwedCents > 0 ? "out" : "in"}>{money(data.totalOwedCents)}</strong>
              <small>{data.openCount} open</small>
            </div>
            <div className="receivable-stat accent-lent">
              <span className="receivable-stat-label">
                <Icon name="history" /> Total lent
              </span>
              <strong>{money(data.totalLentCents)}</strong>
            </div>
            <div className="receivable-stat accent-repaid">
              <span className="receivable-stat-label">
                <Icon name="check" /> Repaid
              </span>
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
          ) : phone ? (
            <ul className="receivable-phone-list">
              {visible.map((entry) => (
                <li key={entry.id} className={entry.settled ? "receivable-phone-row settled" : "receivable-phone-row"}>
                  <button type="button" className="receivable-phone-main" onClick={() => setDetailId(entry.id)}>
                    <span className={entry.settled ? "receivable-avatar settled" : "receivable-avatar"} aria-hidden="true">
                      {initialsOf(entry.personName)}
                    </span>
                    <span className="receivable-phone-name">{entry.personName}</span>
                    <strong className={entry.settled ? "in" : "out"}>
                      {entry.settled ? money(entry.amountCents) : money(entry.remainingCents)}
                    </strong>
                  </button>
                  {!entry.settled ? (
                    <Button
                      tone="primary"
                      className="icon-only-btn"
                      onClick={() => beginPayment(entry)}
                      aria-label={`Record repayment from ${entry.personName}`}
                      title="Record repayment"
                    >
                      <Icon name="cash" />
                    </Button>
                  ) : null}
                </li>
              ))}
            </ul>
          ) : (
            <ul className="receivable-list">
              {visible.map((entry) => {
                const pct = entry.amountCents > 0 ? Math.min(100, Math.round((entry.paidCents / entry.amountCents) * 100)) : 0;
                const overdue = !entry.settled && entry.dueOn && entry.dueOn < today;
                const accrued = calcAccrued(entry, today);
                return (
                  <li key={entry.id} className={entry.settled ? "receivable-card settled" : "receivable-card"}>
                    <div className="receivable-head">
                      <div className="receivable-person">
                        <span className={entry.settled ? "receivable-avatar settled" : "receivable-avatar"} aria-hidden="true">
                          {initialsOf(entry.personName)}
                        </span>
                        <div>
                          <div className="receivable-name-row">
                            <h3>{entry.personName}</h3>
                            {entry.interestRateMonthly > 0 ? (
                              <span className="receivable-pill progress">{entry.interestRateMonthly}₹/mo</span>
                            ) : null}
                            {entry.locked ? (
                              <span className="receivable-pill locked">
                                <Icon name="lock" /> Locked
                              </span>
                            ) : null}
                            {entry.settled ? (
                              <span className="receivable-pill settled">
                                <Icon name="check" /> Settled
                              </span>
                            ) : overdue ? (
                              <span className="receivable-pill overdue">Overdue</span>
                            ) : pct > 0 ? (
                              <span className="receivable-pill progress">{pct}%</span>
                            ) : null}
                          </div>
                          <p className="receivable-meta">
                            <Icon name="calendar" /> {formatDateShort(entry.lentOn)}
                            {entry.dueOn ? (
                              <span className={overdue ? "receivable-due overdue" : "receivable-due"}>
                                {" "}· Due {formatDateShort(entry.dueOn)}
                              </span>
                            ) : null}
                          </p>
                        </div>
                      </div>
                      <div className="receivable-amt">
                        <strong className={entry.settled ? "in" : "out"}>
                          {entry.settled ? money(entry.amountCents) : money(entry.remainingCents)}
                        </strong>
                        <small>
                          {entry.settled
                            ? "Fully repaid"
                            : entry.paidCents > 0
                              ? `of ${money(entry.amountCents)}`
                              : "Remaining"}
                        </small>
                      </div>
                    </div>

                    {!entry.settled && entry.interestRateMonthly > 0 ? (
                      <p className="receivable-interest-banner">
                        Accrued interest: <b className="in">{money(accrued.accruedCents)}</b>{" "}
                        <span>
                          ({accrued.days} {accrued.days === 1 ? "day" : "days"} · {money(accrued.dailyCents)}/day)
                        </span>
                      </p>
                    ) : null}

                    {entry.note ? <p className="receivable-note">{entry.note}</p> : null}

                    <div className="receivable-bar" aria-hidden="true">
                      <i style={{ width: `${pct}%` }} />
                    </div>

                    {entry.payments.length > 0 ? (
                      <ul className="receivable-payments">
                        {entry.payments.map((payment) => (
                          <li key={payment.id}>
                            <span className="receivable-pay-date">
                              <Icon name="check" />
                              {formatDateShort(payment.paidOn)}
                              {payment.note ? ` · ${payment.note}` : ""}
                            </span>
                            <b className="in">
                              {payment.amountCents > 0 ? `+${money(payment.amountCents)}` : "Interest only"}
                              {payment.interestCents > 0 ? (
                                <small className="receivable-interest"> (+{money(payment.interestCents)} int.)</small>
                              ) : null}
                            </b>
                          </li>
                        ))}
                      </ul>
                    ) : null}

                    <div className="receivable-actions">
                      {!entry.settled ? (
                        <Button
                          tone="primary"
                          className="icon-only-btn"
                          onClick={() => beginPayment(entry)}
                          aria-label="Record repayment"
                          title="Record repayment"
                        >
                          <Icon name="cash" />
                        </Button>
                      ) : null}
                      {!entry.locked ? (
                        <>
                          <Button className="icon-only-btn" onClick={() => beginEdit(entry)} aria-label="Edit" title="Edit">
                            <Icon name="pencil" />
                          </Button>
                          <Button className="icon-only-btn" onClick={() => void lockEntry(entry)} aria-label="Lock" title="Lock">
                            <Icon name="lock" />
                          </Button>
                        </>
                      ) : null}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </>
      ) : null}

      <BottomSheet
        open={Boolean(detailEntry)}
        title={detailEntry ? detailEntry.personName : "Details"}
        onClose={() => setDetailId(null)}
      >
        {detailEntry ? (
          <div className="stack">
            <div className="receivable-detail-head">
              <div>
                <p className="receivable-meta">
                  <Icon name="calendar" /> Lent {formatDateShort(detailEntry.lentOn)}
                  {detailEntry.dueOn ? ` · Due ${formatDateShort(detailEntry.dueOn)}` : ""}
                </p>
                <div className="receivable-name-row" style={{ marginTop: 6 }}>
                  {detailEntry.interestRateMonthly > 0 ? (
                    <span className="receivable-pill progress">{detailEntry.interestRateMonthly}₹/mo</span>
                  ) : null}
                  {detailEntry.locked ? (
                    <span className="receivable-pill locked">
                      <Icon name="lock" /> Locked
                    </span>
                  ) : null}
                  {detailEntry.settled ? (
                    <span className="receivable-pill settled">
                      <Icon name="check" /> Settled
                    </span>
                  ) : null}
                </div>
              </div>
              <div className="receivable-amt">
                <strong className={detailEntry.settled ? "in" : "out"}>
                  {detailEntry.settled ? money(detailEntry.amountCents) : money(detailEntry.remainingCents)}
                </strong>
                <small>Lent {money(detailEntry.amountCents)}</small>
              </div>
            </div>

            {!detailEntry.settled && detailEntry.interestRateMonthly > 0 && detailAccrued ? (
              <p className="receivable-interest-banner">
                Accrued interest: <b className="in">{money(detailAccrued.accruedCents)}</b>{" "}
                <span>
                  ({detailAccrued.days} {detailAccrued.days === 1 ? "day" : "days"} · {money(detailAccrued.dailyCents)}/day)
                </span>
              </p>
            ) : null}

            {detailEntry.note ? <p className="receivable-note">{detailEntry.note}</p> : null}

            {detailEntry.payments.length > 0 ? (
              <ul className="receivable-payments">
                {detailEntry.payments.map((payment) => (
                  <li key={payment.id}>
                    <span className="receivable-pay-date">
                      <Icon name="check" />
                      {formatDateShort(payment.paidOn)}
                      {payment.note ? ` · ${payment.note}` : ""}
                    </span>
                    <b className="in">
                      {payment.amountCents > 0 ? `+${money(payment.amountCents)}` : "Interest only"}
                      {payment.interestCents > 0 ? (
                        <small className="receivable-interest"> (+{money(payment.interestCents)} int.)</small>
                      ) : null}
                    </b>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="quiet">No repayments recorded yet.</p>
            )}

            <div className="receivable-actions">
              {!detailEntry.settled ? (
                <Button
                  tone="primary"
                  onClick={() => {
                    const target = detailEntry;
                    setDetailId(null);
                    beginPayment(target);
                  }}
                >
                  <Icon name="cash" /> Repay
                </Button>
              ) : null}
              {!detailEntry.locked ? (
                <>
                  <Button
                    onClick={() => {
                      const target = detailEntry;
                      setDetailId(null);
                      beginEdit(target);
                    }}
                  >
                    <Icon name="pencil" /> Edit
                  </Button>
                  <Button
                    onClick={() => {
                      const target = detailEntry;
                      setDetailId(null);
                      void lockEntry(target);
                    }}
                  >
                    <Icon name="lock" /> Lock
                  </Button>
                </>
              ) : null}
            </div>
          </div>
        ) : null}
      </BottomSheet>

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
          <label className="check-row">
            <input
              type="checkbox"
              checked={hasInterest}
              onChange={(event) => setHasInterest(event.target.checked)}
            />
            <span>Is this for interest?</span>
          </label>
          {hasInterest ? (
            <Field label="Interest rate (₹ per ₹100 / month)">
              <input
                type="number"
                step="0.05"
                min="0"
                max="50"
                required
                placeholder="e.g. 1 for 1₹ interest"
                value={interestRate}
                onChange={(event) => setInterestRate(event.target.value)}
              />
            </Field>
          ) : null}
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
            <p className="quiet">
              Remaining principal: {money(paying.remainingCents)}
              {payingAccrued && paying.interestRateMonthly > 0
                ? ` · ${payingAccrued.days} days interest @ ${paying.interestRateMonthly}₹/mo = ${money(payingAccrued.accruedCents)}`
                : ""}
            </p>
          ) : null}
          <Field label="Principal repaid (₹, 0 for interest-only)">
            <RupeeInput value={payAmount} onChange={setPayAmount} placeholder="0" />
          </Field>
          <Field label="Interest received (₹, optional)">
            <RupeeInput value={payInterest} onChange={setPayInterest} placeholder="0" />
          </Field>
          <p className="quiet">Interest received is automatically added to Revenue as “Interest on owed amount”.</p>
          <Field label="Received on">
            <IndianDateInput required value={paidOn} onChange={onPaidOnChange} />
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

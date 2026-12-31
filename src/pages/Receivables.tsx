import { useEffect, useMemo, useState, type FormEvent } from "react";
import { useSearchParams } from "react-router-dom";
import { accountName, AccountSelect, MAIN_BANK, type AccountList } from "../accounts";
import { api, errorMessage } from "../api";
import { askConfirm } from "../confirm";
import { ListFind } from "../components/ListFind";
import { PeekList, PeekRow } from "../components/PeekList";
import { Banner, Boot, BottomSheet, Button, Field, Icon, IndianDateInput, PageHeader, RupeeInput, SheetActions, useTitle } from "../components/ui";
import { formatDateShort, money, moneyPlain, paiseToInput, todayISO } from "../format";
import { matchesFind } from "../listFind";
import { swipeBtn } from "../listSwipe";
import { useLoad } from "../useLoad";

type Repayment = {
  id: string;
  paidOn: string;
  accountId: string;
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
  lentFrom: string | null;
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
  const [find, setFind] = useState("");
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

  const [sheetOpen, setSheetOpen] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const [personName, setPersonName] = useState("");
  const [lentOn, setLentOn] = useState(todayISO);
  const [dueOn, setDueOn] = useState("");
  const [amount, setAmount] = useState("");
  const [hasInterest, setHasInterest] = useState(false);
  const [interestRate, setInterestRate] = useState("");
  const [note, setNote] = useState("");
  const [lentFrom, setLentFrom] = useState(MAIN_BANK);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState("");

  const [paying, setPaying] = useState<Receivable | null>(null);
  const [paidOn, setPaidOn] = useState(todayISO);
  const [payAmount, setPayAmount] = useState("");
  const [payInterest, setPayInterest] = useState("");
  const [payNote, setPayNote] = useState("");
  const [payInto, setPayInto] = useState(MAIN_BANK);
  const { data: accountList } = useLoad(() => api<AccountList>("/api/accounts"));
  const [paySaving, setPaySaving] = useState(false);
  const [payError, setPayError] = useState("");

  useTitle("Owed to me · My Pocket");

  const entries = data?.entries ?? [];
  const today = data?.today ?? todayISO();

  const visible = useMemo(() => {
    const rows = filter === "open" ? entries.filter((row) => !row.settled) : filter === "settled" ? entries.filter((row) => row.settled) : entries;
    return rows.filter((row) => matchesFind(find, [row.personName, row.note, row.lentOn, row.dueOn, moneyPlain(row.amountCents), moneyPlain(row.remainingCents)]));
  }, [entries, filter, find]);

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
    setLentFrom(MAIN_BANK);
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
    setLentFrom(entry.lentFrom ?? "");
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
    setPayInto(MAIN_BANK);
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
          lentFrom,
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
    if (!(await askConfirm({ title: "Lock entry", message: `Lock ${entry.personName}'s entry? Its name, amount, and dates can't be changed after that. Repayments can still be recorded.`, confirmLabel: "Lock entry", danger: true }))) return;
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
        body: JSON.stringify({ paidOn, amount: payAmount, interest: payInterest, note: payNote, accountId: payInto }),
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
        back="/books"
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

          {entries.length > 0 ? <ListFind value={find} onChange={setFind} placeholder="Find person, note, or amount" label="Find money owed to you" /> : null}
          {visible.length === 0 ? (
            <p className="empty">
              {find.trim()
                ? "Nothing matches that find."
                : filter === "open"
                ? "Nobody owes you right now."
                : filter === "settled"
                  ? "No settled entries yet."
                  : "No entries yet. Tap Add person to record money owed to you."}
            </p>
          ) : (
            <PeekList swipe>
              {visible.map((entry) => (
                <PeekRow
                  key={entry.id}
                  title={entry.personName}
                  meta={`${formatDateShort(entry.lentOn)}${entry.dueOn ? ` · Due ${formatDateShort(entry.dueOn)}` : ""}${entry.settled ? " · Settled" : ""}${entry.locked ? " · Locked" : ""}`}
                  value={entry.settled ? money(entry.amountCents) : money(entry.remainingCents)}
                  onOpen={() => setDetailId(entry.id)}
                  swipeId={`owed-${entry.id}`}
                  swipeStart={!entry.settled ? [swipeBtn("repay", "Repay", "cash", "repay", () => beginPayment(entry))] : []}
                  swipeEnd={entry.locked ? [] : [swipeBtn("lock", "Lock", "lock", "lock", () => void lockEntry(entry)), swipeBtn("edit", "Edit", "pencil", "edit", () => beginEdit(entry))]}
                />
              ))}
            </PeekList>
          )}
        </>
      ) : null}

      <BottomSheet
        open={Boolean(detailEntry)}
        title={detailEntry ? detailEntry.personName : "Details"}
        dialog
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
                <small>
                  Lent {money(detailEntry.amountCents)}
                  {detailEntry.lentFrom ? ` from ${accountName(accountList?.accounts ?? [], detailEntry.lentFrom)}` : ""}
                </small>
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
                      {formatDateShort(payment.paidOn)} · {accountName(accountList?.accounts ?? [], payment.accountId)}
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
          <Field label="Lent from">
            <AccountSelect
              accounts={accountList?.accounts ?? []}
              value={lentFrom}
              onChange={setLentFrom}
              noneLabel={editing && lentFrom === "" ? "Not tracked (older entry)" : undefined}
            />
          </Field>
          <div className="row-two">
            <Field label="Lent on">
              <IndianDateInput required label="Lent on" value={lentOn} onChange={setLentOn} />
            </Field>
            <Field label="Due date (optional)">
              <IndianDateInput label="Due date" value={dueOn} onChange={setDueOn} />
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
          <SheetActions
            saving={saving}
            onCancel={resetForm}
            actionLabel={editing ? "Save changes" : "Add entry"}
            actionIcon={editing ? "check" : "plus"}
          />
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
          <Field label="Received into">
            <AccountSelect accounts={accountList?.accounts ?? []} value={payInto} onChange={setPayInto} />
          </Field>
          <Field label="Received on">
            <IndianDateInput required label="Received on" value={paidOn} onChange={onPaidOnChange} />
          </Field>
          <Field label="Note (optional)">
            <input
              maxLength={240}
              placeholder="e.g. UPI / Cash"
              value={payNote}
              onChange={(event) => setPayNote(event.target.value)}
            />
          </Field>
          <SheetActions
            saving={paySaving}
            onCancel={() => setPaying(null)}
            actionLabel="Save repayment"
            actionIcon="check"
          />
        </form>
      </BottomSheet>
    </div>
  );
}

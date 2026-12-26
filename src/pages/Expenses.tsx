import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { api, upload, errorMessage } from "../api";
import { categoryFamily } from "../categoryFamily";
import { categoryIcon } from "../categoryIcon";
import { paymentIcon } from "../paymentIcon";
import { confirmClosedMonth, SaveCancelled } from "../closedMonth";
import { EntryMenu, NoteName } from "../components/ledger/EntryMenu";
import { ReceiptLink } from "../components/ledger/ReceiptLink";
import { LockControl } from "../components/ledger/RowActions";
import { ReviewThread } from "../components/ledger/ReviewThread";
import { Banner, BottomSheet, Button, Icon, IndianDateInput, PageHeader, RupeeInput, SheetActions, useTitle } from "../components/ui";
import { EmptyLeaf } from "../components/EmptyLeaf";
import { ExpenseCalendar } from "../components/ledger/ExpenseCalendar";
import { LookupField } from "../components/ledger/LookupField";
import { flyLeaf, flyMoney } from "../components/ledger/moneyFlight";
import { formatDateLong, money, paiseToInput, todayISO } from "../format";
import type { Expense, NamedOption, Revenue } from "../types";
import { useLoad } from "../useLoad";
import { useStickyBannerOffset } from "../useStickyBanner";

type ExpensePage = { entries: Expense[]; categories: NamedOption[]; paymentMethods: NamedOption[]; closedMonths: string[] };
type RevenuePage = { entries: Revenue[] };

const RECEIPT_TYPES = ["image/jpeg", "image/png", "image/webp", "application/pdf"];

function receiptFileOf(file: File | undefined | null): File | null {
  if (!file) return null;
  if (!RECEIPT_TYPES.includes(file.type) || file.size > 5 * 1024 * 1024) return null;
  return file;
}

export function Expenses() {
  const { data, error, loading, reload } = useLoad(() => api<ExpensePage>("/api/expenses"));
  const { data: revenueData } = useLoad(() => api<RevenuePage>("/api/revenues"));
  const [amount, setAmount] = useState("");
  const [spentOn, setSpentOn] = useState(todayISO);
  const [note, setNote] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [receiptFile, setReceiptFile] = useState<File | null>(null);
  const [fileKey, setFileKey] = useState(0);
  const [editing, setEditing] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [formError, setFormError] = useState("");
  const [saving, setSaving] = useState(false);
  const [reviewOpen, setReviewOpen] = useState<string | null>(null);
  const [savedCue, setSavedCue] = useState(false);
  const [paymentMethodId, setPaymentMethodId] = useState("");
  const [flashId, setFlashId] = useState<string | null>(null);
  const [calendarMonth, setCalendarMonth] = useState(() => todayISO().slice(0, 7));
  const [selectedDay, setSelectedDay] = useState<string | null>(null);
  const [calendarCollapsed, setCalendarCollapsed] = useState(false);
  const [showWorkDone, setShowWorkDone] = useState(false);
  const [calGrew, setCalGrew] = useState(false);
  const [lockPopId, setLockPopId] = useState<string | null>(null);
  const [clipTick, setClipTick] = useState(0);
  const [clipNodId, setClipNodId] = useState<string | null>(null);
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const focusId = searchParams.get("focus");
  const [returnTo, setReturnTo] = useState<string | null>(null);
  const amountRef = useRef<HTMLInputElement>(null);
  const cueTimer = useRef<number | null>(null);
  useTitle("Expenses · My Pocket");

  // Only prune when the loaded lists change — not when we select a just-created id
  // before reload finishes, which would clear the new category/payment.
  useEffect(() => {
    if (!data) return;
    if (categoryId && !data.categories.some((category) => category.id === categoryId)) {
      setCategoryId("");
    }
    if (paymentMethodId && !data.paymentMethods.some((method) => method.id === paymentMethodId)) {
      setPaymentMethodId("");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- intentionally data-only
  }, [data]);

  const entries = data?.entries ?? [];
  const revenues = revenueData?.entries ?? [];
  const reviewCount = entries.filter((entry) => entry.needsReview).length;
  const total = entries.reduce((sum, entry) => sum + entry.amountCents, 0);
  const today = todayISO();
  const closedMonths = data?.closedMonths ?? [];
  const calendarSpend = useMemo(() => {
    const map = new Map<string, { count: number; totalCents: number }>();
    for (const entry of entries) {
      if (entry.spentOn.slice(0, 7) !== calendarMonth) continue;
      const current = map.get(entry.spentOn) ?? { count: 0, totalCents: 0 };
      current.count += 1;
      current.totalCents += entry.amountCents;
      map.set(entry.spentOn, current);
    }
    return map;
  }, [entries, calendarMonth]);
  const calendarRevenue = useMemo(() => {
    const map = new Map<string, { count: number; totalCents: number }>();
    for (const entry of revenues) {
      if (entry.receivedOn.slice(0, 7) !== calendarMonth) continue;
      const current = map.get(entry.receivedOn) ?? { count: 0, totalCents: 0 };
      current.count += 1;
      current.totalCents += entry.amountCents;
      map.set(entry.receivedOn, current);
    }
    return map;
  }, [revenues, calendarMonth]);
  const calendarMonthOut = [...calendarSpend.values()].reduce((sum, day) => sum + day.totalCents, 0);
  const calendarMonthIn = [...calendarRevenue.values()].reduce((sum, day) => sum + day.totalCents, 0);
  const selectedDayEntries = useMemo(
    () => (selectedDay ? entries.filter((entry) => entry.spentOn === selectedDay) : []),
    [entries, selectedDay],
  );
  const selectedDayOut = selectedDayEntries.reduce((sum, entry) => sum + entry.amountCents, 0);
  useStickyBannerOffset(Boolean(selectedDay));

  useEffect(() => {
    if (!focusId || !data) return;
    const target = data.entries.find((entry) => entry.id === focusId);
    const from = searchParams.get("from");
    const dayParam = searchParams.get("day");
    setSearchParams((params) => {
      params.delete("focus");
      params.delete("from");
      params.delete("day");
      return params;
    }, { replace: true });
    if (from === "today") {
      const q = new URLSearchParams({ view: "today" });
      if (dayParam && /^\d{4}-\d{2}-\d{2}$/.test(dayParam)) q.set("day", dayParam);
      setReturnTo(`/books/reports?${q}`);
    } else {
      setReturnTo(null);
    }
    if (!target) return;
    setCalendarMonth(target.spentOn.slice(0, 7));
    setSelectedDay(target.spentOn);
    setCalendarCollapsed(true);
    setShowWorkDone(false);
    setFlashId(focusId);
    window.setTimeout(() => {
      document.getElementById(`entry-${focusId}`)?.scrollIntoView({ block: "center", behavior: "smooth" });
    }, 80);
    window.setTimeout(() => setFlashId((current) => (current === focusId ? null : current)), 3200);
  }, [focusId, data, searchParams, setSearchParams]);

  function flashSaved() {
    setSavedCue(true);
    if (cueTimer.current) window.clearTimeout(cueTimer.current);
    cueTimer.current = window.setTimeout(() => setSavedCue(false), 1600);
  }

  useEffect(() => () => {
    if (cueTimer.current) window.clearTimeout(cueTimer.current);
  }, []);
  const editingEntry = entries.find((entry) => entry.id === editing);
  function resetForm() {
    setEditing(null);
    setAdding(false);
    setAmount("");
    setNote("");
    setPaymentMethodId("");
    setSpentOn(todayISO());
    setReceiptFile(null);
    setFileKey((key) => key + 1);
  }

  function clearForm() {
    setAmount("");
    setCategoryId("");
    setPaymentMethodId("");
    setNote("");
    setReceiptFile(null);
    setFileKey((key) => key + 1);
    setFormError("");
  }

  function beginAdd(day = selectedDay ?? todayISO()) {
    resetForm();
    setSpentOn(day);
    setAdding(true);
    setCalendarMonth(day.slice(0, 7));
    setSelectedDay(day);
    setCalendarCollapsed(true);
  }

  function openDay(day: string) {
    setSelectedDay(day);
    setCalendarMonth(day.slice(0, 7));
    setCalendarCollapsed(true);
    setShowWorkDone(false);
    setEditing(null);
    setReviewOpen(null);
    setAdding(false);
    setFormError("");
  }

  function workDone() {
    if (returnTo) {
      const path = returnTo;
      setReturnTo(null);
      navigate(path);
      return;
    }
    setSelectedDay(null);
    setCalendarCollapsed(false);
    setCalGrew(true);
    setShowWorkDone(false);
    setAdding(false);
    setEditing(null);
    setReviewOpen(null);
    setFormError("");
  }

  function beginEdit(entry: Expense) {
    if (entry.locked) {
      setFormError("That expense is locked and cannot be changed.");
      return;
    }
    setAdding(false);
    setEditing(entry.id);
    setShowWorkDone(false);
    setAmount(paiseToInput(entry.amountCents));
    setSpentOn(entry.spentOn);
    setNote(entry.note);
    setPaymentMethodId(entry.paymentMethodId ?? "");
    setCategoryId(entry.categoryId);
    setReceiptFile(null);
    setFileKey((key) => key + 1);
    setFormError("");
  }

  async function lockExpense(entry: Expense) {
    if (entry.locked) return;
    if (!window.confirm(`Lock this expense? It cannot be changed after that.`)) return;
    setFormError("");
    try {
      if (editing === entry.id) resetForm();
      await api(`/api/expenses/${entry.id}/lock`, { method: "POST", body: "{}" });
      setShowWorkDone(true);
      setLockPopId(entry.id);
      await reload();
      window.setTimeout(() => setLockPopId((id) => (id === entry.id ? null : id)), 720);
    } catch (err) {
      setFormError(errorMessage(err, "Could not lock that expense."));
    }
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (!spentOn) {
      setFormError("Choose a date.");
      return;
    }
    if (!amount.trim()) {
      setFormError("Enter an amount.");
      return;
    }
    if (!paymentMethodId) {
      setFormError("Choose a payment method.");
      return;
    }
    if (!categoryId) {
      setFormError("Choose a category.");
      return;
    }
    if (receiptFile && receiptFile.size > 5 * 1024 * 1024) {
      setFormError("Receipts must be 5 MB or smaller.");
      return;
    }
    const editingId = editing;
    if (editingId) {
      const previous = entries.find((entry) => entry.id === editingId);
      if (!confirmClosedMonth([spentOn, previous?.spentOn ?? ""], closedMonths)) return;
    }
    setFormError("");
    setSaving(true);
    try {
      const saved = await api<Expense>(editingId ? `/api/expenses/${editingId}` : "/api/expenses", {
        method: editingId ? "PATCH" : "POST",
        body: JSON.stringify({ amount, spentOn, note, categoryId, paymentMethodId }),
      });
      const launch = editingId ? null : amountRef.current?.getBoundingClientRect() ?? null;
      if (receiptFile) {
        try {
          await upload(`/api/expenses/${saved.id}/receipt`, receiptFile);
        } catch (err) {
          setAdding(false);
          setEditing(saved.id);
          setFormError(`Saved, but the receipt did not upload. ${errorMessage(err)}`);
          await reload();
          return;
        }
      }
      if (editingId) {
        resetForm();
      } else {
        setAmount("");
        setNote("");
        setReceiptFile(null);
        setFileKey((key) => key + 1);
        setAdding(true);
        setEditing(null);
        setFormError("");
        setSelectedDay(spentOn);
        setCalendarMonth(spentOn.slice(0, 7));
        setCalendarCollapsed(true);
        flashSaved();
      }
      setShowWorkDone(true);
      await reload();
      if (!editingId) {
        amountRef.current?.focus({ preventScroll: true });
        if (launch) {
          flyMoney(launch, saved.amountCents, [`[data-day-total="${saved.spentOn}"]`, `[data-month-total="${saved.spentOn.slice(0, 7)}"]`]);
          flyLeaf(launch, saved.spentOn, "out");
        }
      }
    } catch (err) {
      setFormError(errorMessage(err, "Could not save that expense."));
    } finally {
      setSaving(false);
    }
  }

  async function addReviewNote(entry: Expense, note: string) {
    if (!confirmClosedMonth([entry.spentOn], closedMonths)) throw new SaveCancelled();
    await api(`/api/expenses/${entry.id}/review-notes`, { method: "POST", body: JSON.stringify({ note }) });
    setShowWorkDone(true);
    await reload();
  }

  async function clearReview(entry: Expense, note: string) {
    if (!confirmClosedMonth([entry.spentOn], closedMonths)) throw new SaveCancelled();
    await api(`/api/expenses/${entry.id}/review`, {
      method: "PATCH",
      body: JSON.stringify({ needsReview: false, note }),
    });
    setShowWorkDone(true);
    await reload();
  }

  async function attachReceipt(entry: Expense, file: File) {
    if (entry.locked) {
      setFormError("That expense is locked and cannot be changed.");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setFormError("Receipts must be 5 MB or smaller.");
      return;
    }
    if (!confirmClosedMonth([entry.spentOn], closedMonths)) return;
    setFormError("");
    try {
      await upload(`/api/expenses/${entry.id}/receipt`, file);
      setShowWorkDone(true);
      setClipNodId(entry.id);
      await reload();
      window.setTimeout(() => setClipNodId((id) => (id === entry.id ? null : id)), 500);
    } catch (err) {
      setFormError(errorMessage(err, "Could not attach that receipt."));
    }
  }

  async function removeReceipt() {
    if (!editing) return;
    const previous = entries.find((entry) => entry.id === editing);
    if (!confirmClosedMonth([previous?.spentOn ?? ""], closedMonths)) return;
    setFormError("");
    try {
      await api(`/api/expenses/${editing}/receipt`, { method: "DELETE" });
      await reload();
    } catch (err) {
      setFormError(errorMessage(err, "Could not remove that receipt."));
    }
  }

  const editor = (
    <form
      className="expense-editor receipt-drop"
      onSubmit={(event) => void onSubmit(event)}
      onDragOver={(event) => {
        event.preventDefault();
        event.currentTarget.classList.add("dragging");
      }}
      onDragLeave={(event) => event.currentTarget.classList.remove("dragging")}
      onDrop={(event) => {
        event.preventDefault();
        event.currentTarget.classList.remove("dragging");
        const file = receiptFileOf(event.dataTransfer.files?.[0]);
        if (file) setReceiptFile(file);
        else setFormError("Drop a JPG, PNG, WEBP, or PDF under 5 MB.");
      }}
    >
      {savedCue ? (
        <p className="saved-cue" aria-live="polite">
          <Icon name="check" /> Saved · next line
        </p>
      ) : null}
      <div className="expense-editor-main">
        <label className="exp-field exp-date">
          <span>
            Date <i aria-hidden="true">*</i>
          </span>
          <IndianDateInput required label="Date" value={spentOn} onChange={setSpentOn} />
        </label>
        <div className="exp-amount-pay">
          <label className="exp-field exp-amount">
            <span>
              Amount <i aria-hidden="true">*</i>
            </span>
            <RupeeInput ref={amountRef} required value={amount} onChange={setAmount} />
          </label>
          <LookupField
            className="exp-pay"
            label="Payment"
            required
            options={data?.paymentMethods ?? []}
            value={paymentMethodId}
            onChange={setPaymentMethodId}
            createNoun="payment method"
            namePlaceholder="e.g. Card"
            iconOf={paymentIcon}
            onCreate={async (name) => {
              const created = await api<{ id: string; name: string }>("/api/payment-methods", {
                method: "POST",
                body: JSON.stringify({ name }),
              });
              void reload();
              return created;
            }}
          />
        </div>
        <LookupField
          className="exp-category"
          label="Category"
          required
          options={data?.categories ?? []}
          value={categoryId}
          onChange={setCategoryId}
          createNoun="category"
          iconOf={categoryIcon}
          onCreate={async (name) => {
            const created = await api<{ id: string; name: string }>("/api/expense-categories", {
              method: "POST",
              body: JSON.stringify({ name }),
            });
            void reload();
            return created;
          }}
        />
        <label className="exp-field exp-note">
          <span>Note</span>
          <input aria-label="Note" placeholder="Optional" maxLength={400} value={note} onChange={(event) => setNote(event.target.value)} />
        </label>
        <div className="expense-editor-foot">
          <div className="sheet-receipt-row">
            <label key={clipTick} className={clipTick ? "icon-btn clip-nod" : "icon-btn"} title="Attach a receipt">
              <Icon name="paperclip" />
              <input
                key={fileKey}
                className="sr-only"
                type="file"
                accept="image/jpeg,image/png,image/webp,application/pdf"
                onChange={(event) => {
                  const file = event.target.files?.[0] ?? null;
                  setReceiptFile(file);
                  if (file) setClipTick((n) => n + 1);
                }}
              />
            </label>
            {editingEntry?.receiptName ? <ReceiptLink kind="expenses" id={editingEntry.id} name={editingEntry.receiptName} /> : null}
            {editingEntry?.receiptName ? (
              <button className="text-btn" type="button" onClick={() => void removeReceipt()}>
                Remove
              </button>
            ) : null}
            {receiptFile ? <span className="file-name">{receiptFile.name}</span> : null}
          </div>
          <SheetActions
            saving={saving}
            onCancel={resetForm}
            onClear={clearForm}
            actionLabel={editing ? "Save changes" : "Add expense"}
            actionIcon={editing ? "check" : "plus"}
          />
        </div>
      </div>
    </form>
  );

  const sheetOpen = adding || Boolean(editing);

  return (
    <div className="page">
      <PageHeader
        title="Expenses"
        lede={
          selectedDay
            ? undefined
            : loading
              ? "Loading…"
              : `${entries.length} ${entries.length === 1 ? "entry" : "entries"} · ${money(total)}${reviewCount ? ` · ${reviewCount} to review` : ""}`
        }
        action={
          selectedDay ? undefined : (
            <Button tone="primary" className="btn-icon" onClick={() => beginAdd()} disabled={adding} aria-label="New expense" title="New expense">
              <Icon name="plus" />
            </Button>
          )
        }
      />
      {error ? <Banner tone="error">{error}</Banner> : null}
      {formError && !(adding || editing) ? <Banner tone="error">{formError}</Banner> : null}
        {loading ? <p className="empty">Loading expenses…</p> : null}
        {!calendarCollapsed ? (
          <div className={calGrew ? "cal-grow" : undefined}>
          <ExpenseCalendar
            mode="out"
            month={calendarMonth}
            today={today}
            selectedDay={selectedDay}
            spendByDay={calendarSpend}
            revenueByDay={calendarRevenue}
            monthOutCents={calendarMonthOut}
            monthInCents={calendarMonthIn}
            onMonthChange={(month) => {
              setCalendarMonth(month);
              setSelectedDay(null);
              setShowWorkDone(false);
              setAdding(false);
              setEditing(null);
            }}
            onSelectDay={openDay}
            onEmptyAdd={() => beginAdd(calendarMonth === today.slice(0, 7) ? today : `${calendarMonth}-01`)}
            emptyAddLabel="Add expense"
          />
          </div>
        ) : null}
        {selectedDay ? (
          <section className="day-panel" aria-label={`Day report for ${formatDateLong(selectedDay)}`}>
            <header className="day-panel-head">
              <div className="day-panel-head-main">
                <button
                  className="icon-btn day-back"
                  type="button"
                  aria-label={returnTo ? "Back to today’s transactions" : "Back to calendar"}
                  title="Back"
                  onClick={workDone}
                >
                  <Icon name="back" />
                </button>
                <strong>{formatDateLong(selectedDay)}</strong>
              </div>
              <div className="form-actions">
                <Button tone="primary" className="btn-icon" onClick={() => beginAdd(selectedDay)} disabled={adding && spentOn === selectedDay} aria-label="Add expense" title="Add expense">
                  <Icon name="plus" />
                </Button>
                {showWorkDone ? (
                  <Button tone="primary" size="small" onClick={workDone}>
                    <Icon name="check" /> Work Done
                  </Button>
                ) : null}
              </div>
            </header>
            <div className="day-report-sections">
              <section className="day-report-block">
                <ul className="day-panel-list">
                  {selectedDayEntries.length === 0 ? (
                    <li className="day-empty">
                      <EmptyLeaf>No expenses this day.</EmptyLeaf>
                    </li>
                  ) : null}
                  {selectedDayEntries.map((entry) => (
                      <li
                        key={entry.id}
                        id={`entry-${entry.id}`}
                        className={[entry.needsReview ? "needs-review" : "", entry.locked ? "locked" : "", lockPopId === entry.id ? "lock-in" : "", flashId === entry.id ? "focus-flash" : "", editing === entry.id ? "editing" : ""].filter(Boolean).join(" ") || undefined}
                      >
                        <div className="day-item">
                          <NoteName
                            name={entry.categoryName}
                            note={[entry.note, entry.paymentMethodName].filter(Boolean).join("\n")}
                            family={categoryFamily(entry.categoryName)}
                            icon={categoryIcon(entry.categoryName)}
                          />
                          <strong className="amount-out">{money(entry.amountCents)}</strong>
                          <span className="day-tools">
                            <LockControl locked={entry.locked} pop={lockPopId === entry.id} onLock={entry.locked ? undefined : () => void lockExpense(entry)} />
                            {entry.locked ? null : (
                              <button className="icon-btn" type="button" aria-label="Edit" title="Edit" onClick={() => beginEdit(entry)}>
                                <Icon name="pencil" />
                              </button>
                            )}
                            <EntryMenu
                              needsReview={entry.needsReview}
                              log={entry.log}
                              locked={entry.locked}
                              receiptName={entry.receiptName}
                              receiptKind="expenses"
                              receiptId={entry.id}
                              clipNod={clipNodId === entry.id}
                              onAttachReceipt={(file) => void attachReceipt(entry, file)}
                              onReview={() => setReviewOpen((id) => (id === entry.id ? null : entry.id))}
                            />
                          </span>
                        </div>
                        {reviewOpen === entry.id ? (
                          <ReviewThread
                            needsReview={entry.needsReview}
                            log={entry.log}
                            onSubmit={(note) => addReviewNote(entry, note)}
                            onClear={(note) => clearReview(entry, note)}
                            onClose={() => setReviewOpen(null)}
                          />
                        ) : null}
                      </li>
                  ))}
                  {selectedDayEntries.length > 0 ? (
                    <li className="day-total-row">
                      <span>Total</span>
                      <strong className="amount-out" data-day-total={selectedDay}>{money(selectedDayOut)}</strong>
                    </li>
                  ) : null}
                </ul>
              </section>
            </div>
          </section>
        ) : null}

      <BottomSheet
        open={sheetOpen}
        title={editing ? "Edit expense" : "New expense"}
        onClose={resetForm}
      >
        {formError ? <Banner tone="error">{formError}</Banner> : null}
        {editor}
      </BottomSheet>
    </div>
  );
}

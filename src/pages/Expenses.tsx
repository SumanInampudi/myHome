import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { api, ApiError, upload } from "../api";
import { categoryFamily } from "../categoryFamily";
import { confirmClosedMonth, SaveCancelled } from "../closedMonth";
import { EntryMenu, NoteName } from "../components/ledger/EntryMenu";
import { HistoryTip } from "../components/ledger/HistoryTip";
import { ReceiptLink } from "../components/ledger/ReceiptLink";
import { RepeatMonth } from "../components/ledger/RepeatMonth";
import { EditActions, LockControl } from "../components/ledger/RowActions";
import { ReviewThread } from "../components/ledger/ReviewThread";
import { Banner, Button, Icon, IndianDateInput, PageHeader, RupeeInput, useTitle } from "../components/ui";
import { ExpenseCalendar } from "../components/ledger/ExpenseCalendar";
import { flyLeaf, flyMoney } from "../components/ledger/moneyFlight";
import { formatDate, money, paiseToInput, todayISO } from "../format";
import { entryHref } from "../entryLinks";
import type { Expense, NamedOption, Revenue, TaxTag } from "../types";
import { useLoad } from "../useLoad";
import { TAX_TAG_LABELS } from "../visuals";

type ExpensePage = { entries: Expense[]; categories: NamedOption[]; closedMonths: string[] };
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
  const [repeating, setRepeating] = useState(false);
  const [savedCue, setSavedCue] = useState(false);
  const [taxTag, setTaxTag] = useState<TaxTag | "">("");
  const [flashId, setFlashId] = useState<string | null>(null);
  const [calendarMonth, setCalendarMonth] = useState(() => todayISO().slice(0, 7));
  const [selectedDay, setSelectedDay] = useState<string | null>(null);
  const [calendarCollapsed, setCalendarCollapsed] = useState(false);
  const [showWorkDone, setShowWorkDone] = useState(false);
  const [calGrew, setCalGrew] = useState(false);
  const [lockPopId, setLockPopId] = useState<string | null>(null);
  const [clipTick, setClipTick] = useState(0);
  const [clipNodId, setClipNodId] = useState<string | null>(null);
  const [searchParams, setSearchParams] = useSearchParams();
  const focusId = searchParams.get("focus");
  const amountRef = useRef<HTMLInputElement>(null);
  const cueTimer = useRef<number | null>(null);
  useTitle("Expenses · EvLeaf");

  useEffect(() => {
    if (!data) return;
    if (!data.categories.some((category) => category.id === categoryId)) {
      setCategoryId(data.categories[0]?.id ?? "");
    }
  }, [data, categoryId]);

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
  const selectedDayRevenue = useMemo(
    () => (selectedDay ? revenues.filter((entry) => entry.receivedOn === selectedDay) : []),
    [revenues, selectedDay],
  );
  const selectedDayOut = selectedDayEntries.reduce((sum, entry) => sum + entry.amountCents, 0);
  const selectedDayIn = selectedDayRevenue.reduce((sum, entry) => sum + entry.amountCents, 0);
  const selectedDayNet = selectedDayIn - selectedDayOut;

  useEffect(() => {
    if (!focusId || !data) return;
    const target = data.entries.find((entry) => entry.id === focusId);
    setSearchParams((params) => {
      params.delete("focus");
      return params;
    }, { replace: true });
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
  }, [focusId, data, setSearchParams]);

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
    setTaxTag("");
    setSpentOn(todayISO());
    setReceiptFile(null);
    setFileKey((key) => key + 1);
  }

  function beginAdd(day = selectedDay ?? todayISO()) {
    resetForm();
    setSpentOn(day);
    setAdding(true);
    setCategoryId(data?.categories[0]?.id ?? "");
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
    setTaxTag(entry.taxTag ?? "");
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
      setFormError(err instanceof ApiError ? err.message : "Could not lock that expense.");
    }
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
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
        body: JSON.stringify({ amount, spentOn, note, categoryId, taxTag: taxTag || null }),
      });
      const launch = editingId ? null : amountRef.current?.getBoundingClientRect() ?? null;
      if (receiptFile) {
        try {
          await upload(`/api/expenses/${saved.id}/receipt`, receiptFile);
        } catch (err) {
          setAdding(false);
          setEditing(saved.id);
          setFormError(err instanceof ApiError ? `Saved, but the receipt did not upload. ${err.message}` : "Saved, but the receipt did not upload.");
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
      setFormError(err instanceof ApiError ? err.message : "Could not save that expense.");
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
      setFormError(err instanceof ApiError ? err.message : "Could not attach that receipt.");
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
      setFormError(err instanceof ApiError ? err.message : "Could not remove that receipt.");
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
      {savedCue ? <p className="saved-cue" aria-live="polite">Saved · next line</p> : null}
      <div className="expense-editor-main">
        <label className="exp-field exp-date">
          <span>Date</span>
          <IndianDateInput required label="Date" value={spentOn} onChange={setSpentOn} />
        </label>
        <label className="exp-field exp-amount">
          <span>Amount</span>
          <RupeeInput ref={amountRef} required value={amount} onChange={setAmount} />
        </label>
        <label className="exp-field exp-pay">
          <span>Payment</span>
          <select aria-label="Payment" value={taxTag} onChange={(event) => setTaxTag(event.target.value as TaxTag | "")}>
            <option value="">Choose</option>
            {Object.entries(TAX_TAG_LABELS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label className="exp-field exp-category">
          <span>Category</span>
          <select required aria-label="Category" value={categoryId} onChange={(event) => setCategoryId(event.target.value)}>
            {data?.categories.map((category) => (
              <option key={category.id} value={category.id}>
                {category.name}
              </option>
            ))}
          </select>
        </label>
        <label className="exp-field exp-note">
          <span>Note</span>
          <input aria-label="Note" placeholder="Optional" maxLength={400} value={note} onChange={(event) => setNote(event.target.value)} />
        </label>
        <div className="expense-editor-foot">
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
          <EditActions saving={saving} onCancel={resetForm} />
        </div>
      </div>
    </form>
  );

  return (
    <div className="page">
      <PageHeader
        title="Expenses"
        lede={loading ? "Loading…" : `${entries.length} ${entries.length === 1 ? "entry" : "entries"} · ${money(total)}${reviewCount ? ` · ${reviewCount} to review` : ""}`}
        action={
          <div className="form-actions">
            <Button pressed={repeating} onClick={() => setRepeating((open) => !open)} disabled={loading}>
              Repeat last month
            </Button>
            <Button tone="primary" onClick={() => beginAdd()} disabled={adding}>
              <Icon name="plus" /> New expense
            </Button>
          </div>
        }
      />
      {error ? <Banner tone="error">{error}</Banner> : null}
      {formError ? <Banner tone="error">{formError}</Banner> : null}
      {repeating ? (
        <RepeatMonth
          entries={entries}
          onClose={() => setRepeating(false)}
          onSaved={async () => {
            setRepeating(false);
            await reload();
          }}
        />
      ) : null}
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
          />
          </div>
        ) : null}
        {selectedDay ? (
          <section className="day-panel" aria-label={`Day report for ${formatDate(selectedDay)}`}>
            <header className="day-panel-head">
              <div>
                <strong>{formatDate(selectedDay)}</strong>
                <div className="day-report-stats">
                  <span className="cal-stat out">
                    <em>Out</em>
                    <b data-day-total={selectedDay}>{money(selectedDayOut)}</b>
                  </span>
                  <span className="cal-stat in">
                    <em>In</em>
                    <b>{money(selectedDayIn)}</b>
                  </span>
                  <span className={["cal-stat net", selectedDayNet < 0 ? "negative" : ""].filter(Boolean).join(" ")}>
                    <em>Net</em>
                    <b>{money(selectedDayNet)}</b>
                  </span>
                </div>
              </div>
              <div className="form-actions">
                <Button size="small" onClick={() => beginAdd(selectedDay)} disabled={adding && spentOn === selectedDay}>
                  <Icon name="plus" /> Add expense
                </Button>
                {showWorkDone ? (
                  <Button tone="primary" size="small" onClick={workDone}>
                    <Icon name="check" /> Work Done
                  </Button>
                ) : (
                  <button
                    className="text-btn"
                    type="button"
                    onClick={workDone}
                  >
                    Back to calendar
                  </button>
                )}
              </div>
            </header>
            {adding && spentOn === selectedDay ? <div className="editor-band">{editor}</div> : null}
            <div className="day-report-sections">
              <section className="day-report-block">
                <h3>Expenses</h3>
                <ul className="day-panel-list">
                  {selectedDayEntries.length === 0 ? <li className="day-empty">No expenses this day.</li> : null}
                  {selectedDayEntries.map((entry) =>
                    editing === entry.id ? (
                      <li key={entry.id} className="editor-band">
                        {editor}
                      </li>
                    ) : (
                      <li
                        key={entry.id}
                        id={`entry-${entry.id}`}
                        className={[entry.needsReview ? "needs-review" : "", entry.locked ? "locked" : "", lockPopId === entry.id ? "lock-in" : "", flashId === entry.id ? "focus-flash" : ""].filter(Boolean).join(" ") || undefined}
                      >
                        <div className="day-item">
                          <NoteName
                            name={entry.categoryName}
                            note={[entry.note, entry.taxTag ? TAX_TAG_LABELS[entry.taxTag] : ""].filter(Boolean).join("\n")}
                            family={categoryFamily(entry.categoryName)}
                          />
                          <strong className="amount-out">{money(entry.amountCents)}</strong>
                          <span className="day-tools">
                            {entry.locked ? <span className={lockPopId === entry.id ? "locked-mark lock-pop" : "locked-mark"}>Locked</span> : null}
                            {entry.receiptName ? (
                              <span className={clipNodId === entry.id ? "clip-nod" : undefined}>
                                <ReceiptLink compact kind="expenses" id={entry.id} name={entry.receiptName} />
                              </span>
                            ) : entry.locked ? null : (
                              <label className="icon-btn" title="Attach a receipt">
                                <Icon name="paperclip" />
                                <span className="sr-only">Attach a receipt</span>
                                <input
                                  className="sr-only"
                                  type="file"
                                  accept="image/jpeg,image/png,image/webp,application/pdf"
                                  aria-label={`Attach a receipt for ${entry.categoryName}`}
                                  onChange={(event) => {
                                    const file = event.target.files?.[0];
                                    event.target.value = "";
                                    if (file) void attachReceipt(entry, file);
                                  }}
                                />
                              </label>
                            )}
                            <HistoryTip entries={entry.log} />
                            <LockControl locked={entry.locked} pop={lockPopId === entry.id} onLock={entry.locked ? undefined : () => void lockExpense(entry)} />
                            {entry.locked ? null : (
                              <button className="icon-btn" type="button" aria-label="Edit" title="Edit" onClick={() => beginEdit(entry)}>
                                <Icon name="pencil" />
                              </button>
                            )}
                            <EntryMenu
                              needsReview={entry.needsReview}
                              log={entry.log}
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
                    ),
                  )}
                  <li className="day-add-row">
                    <button type="button" className="day-add-btn" onClick={() => beginAdd(selectedDay)} disabled={adding && spentOn === selectedDay && !editing}>
                      <Icon name="plus" />
                      <span>Add expense for {formatDate(selectedDay)}</span>
                    </button>
                  </li>
                </ul>
              </section>
              <section className="day-report-block">
                <h3>
                  Revenue
                  <Link className="text-btn" to="/books/revenue">
                    Open revenue
                  </Link>
                </h3>
                <ul className="day-panel-list">
                  {selectedDayRevenue.length === 0 ? <li className="day-empty">No revenue this day.</li> : null}
                  {selectedDayRevenue.map((entry) => (
                    <li key={entry.id}>
                      <div className="day-item">
                        <NoteName name={entry.componentName} note={entry.note} />
                        <strong className="amount-in">{money(entry.amountCents)}</strong>
                        <span className="day-tools">
                          <Link className="text-btn" to={entryHref("revenue", entry.id)}>
                            Open
                          </Link>
                        </span>
                      </div>
                    </li>
                  ))}
                </ul>
              </section>
            </div>
          </section>
        ) : null}

    </div>
  );
}

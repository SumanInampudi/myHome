import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { api, ApiError, upload } from "../api";
import { categoryFamily } from "../categoryFamily";
import { confirmClosedMonth, SaveCancelled } from "../closedMonth";
import { groupByDay } from "../components/ledger/DayTotal";
import { EntryMenu, NoteName } from "../components/ledger/EntryMenu";
import { LedgerFind } from "../components/ledger/LedgerFind";
import { ReceiptLink } from "../components/ledger/ReceiptLink";
import { RepeatMonth } from "../components/ledger/RepeatMonth";
import { EditActions } from "../components/ledger/RowActions";
import { ReviewThread } from "../components/ledger/ReviewThread";
import { Banner, Button, Field, Icon, IndianDateInput, PageHeader, useTitle } from "../components/ui";
import { formatDate, formatMonth, matchesLedgerSearch, money, paiseToInput, todayISO, weekStartISO } from "../format";
import type { Expense, NamedOption } from "../types";
import { useLoad } from "../useLoad";

type ExpensePage = { entries: Expense[]; categories: NamedOption[]; closedMonths: string[] };
type WindowId = "all" | "today" | "week";

const DAYS_PER_PAGE = 6;
const RECEIPT_TYPES = ["image/jpeg", "image/png", "image/webp", "application/pdf"];

function receiptFileOf(file: File | undefined | null): File | null {
  if (!file) return null;
  if (!RECEIPT_TYPES.includes(file.type) || file.size > 5 * 1024 * 1024) return null;
  return file;
}

function pagesOf(entries: Expense[]) {
  const days = groupByDay(entries, (entry) => entry.spentOn);
  const pages: (typeof days)[] = [];
  for (let index = 0; index < days.length; index += DAYS_PER_PAGE) {
    pages.push(days.slice(index, index + DAYS_PER_PAGE));
  }
  return pages;
}

export function Expenses() {
  const { data, error, loading, reload } = useLoad(() => api<ExpensePage>("/api/expenses"));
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
  const [reviewOnly, setReviewOnly] = useState(false);
  const [query, setQuery] = useState("");
  const [typeId, setTypeId] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [page, setPage] = useState(1);
  const [reviewOpen, setReviewOpen] = useState<string | null>(null);
  const [repeating, setRepeating] = useState(false);
  const [windowId, setWindowId] = useState<WindowId>("all");
  const [savedCue, setSavedCue] = useState(false);
  const [dropDay, setDropDay] = useState<string | null>(null);
  const [showAllTypes, setShowAllTypes] = useState(false);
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
  const reviewCount = entries.filter((entry) => entry.needsReview).length;
  const total = entries.reduce((sum, entry) => sum + entry.amountCents, 0);
  const today = todayISO();
  const weekStart = weekStartISO();
  const filtersOn = reviewOnly || query.trim() !== "" || typeId !== "" || from !== "" || to !== "" || windowId !== "all";
  const closedMonths = data?.closedMonths ?? [];
  const filtered = useMemo(() => {
    return entries.filter((entry) => {
      if (windowId === "today" && entry.spentOn !== today) return false;
      if (windowId === "week" && entry.spentOn < weekStart) return false;
      if (reviewOnly && !entry.needsReview) return false;
      if (typeId && entry.categoryId !== typeId) return false;
      if (from && entry.spentOn < from) return false;
      if (to && entry.spentOn > to) return false;
      if (!matchesLedgerSearch(query, `${entry.note} ${entry.categoryName}`, entry.amountCents)) return false;
      return true;
    });
  }, [entries, reviewOnly, typeId, from, to, query, windowId, today, weekStart]);
  const filteredTotal = filtered.reduce((sum, entry) => sum + entry.amountCents, 0);
  const typeTotals = useMemo(() => {
    const totals = new Map<string, { id: string; name: string; cents: number }>();
    for (const entry of filtered) {
      const current = totals.get(entry.categoryId) ?? { id: entry.categoryId, name: entry.categoryName, cents: 0 };
      current.cents += entry.amountCents;
      current.name = entry.categoryName;
      totals.set(entry.categoryId, current);
    }
    return [...totals.values()].sort((left, right) => right.cents - left.cents || left.name.localeCompare(right.name));
  }, [filtered]);
  const monthTotals = useMemo(() => {
    const totals = new Map<string, number>();
    for (const entry of filtered) {
      const month = entry.spentOn.slice(0, 7);
      totals.set(month, (totals.get(month) ?? 0) + entry.amountCents);
    }
    return totals;
  }, [filtered]);
  const pages = useMemo(() => pagesOf(filtered), [filtered]);
  const pageCount = Math.max(pages.length, 1);
  const safePage = Math.min(page, pageCount);
  const pageDays = pages[safePage - 1] ?? [];
  const monthBands = useMemo(() => {
    const bands: { month: string; days: typeof pageDays }[] = [];
    for (const day of pageDays) {
      const month = day.day.slice(0, 7);
      const last = bands[bands.length - 1];
      if (last?.month === month) last.days.push(day);
      else bands.push({ month, days: [day] });
    }
    return bands;
  }, [pageDays]);

  useEffect(() => {
    if (page > pageCount) setPage(pageCount);
  }, [page, pageCount]);

  function clearFilters() {
    setQuery("");
    setTypeId("");
    setFrom("");
    setTo("");
    setReviewOnly(false);
    setWindowId("all");
    setPage(1);
  }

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
    setSpentOn(todayISO());
    setReceiptFile(null);
    setFileKey((key) => key + 1);
  }

  function beginAdd() {
    resetForm();
    setAdding(true);
    setCategoryId(data?.categories[0]?.id ?? "");
  }

  function beginEdit(entry: Expense) {
    setAdding(false);
    setEditing(entry.id);
    setAmount(paiseToInput(entry.amountCents));
    setSpentOn(entry.spentOn);
    setNote(entry.note);
    setCategoryId(entry.categoryId);
    setReceiptFile(null);
    setFileKey((key) => key + 1);
    setFormError("");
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
        body: JSON.stringify({ amount, spentOn, note, categoryId }),
      });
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
        flashSaved();
      }
      await reload();
      if (!editingId) amountRef.current?.focus();
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : "Could not save that expense.");
    } finally {
      setSaving(false);
    }
  }

  async function addReviewNote(entry: Expense, note: string) {
    if (!confirmClosedMonth([entry.spentOn], closedMonths)) throw new SaveCancelled();
    await api(`/api/expenses/${entry.id}/review-notes`, { method: "POST", body: JSON.stringify({ note }) });
    await reload();
  }

  async function clearReview(entry: Expense, note: string) {
    if (!confirmClosedMonth([entry.spentOn], closedMonths)) throw new SaveCancelled();
    await api(`/api/expenses/${entry.id}/review`, {
      method: "PATCH",
      body: JSON.stringify({ needsReview: false, note }),
    });
    await reload();
  }

  async function attachReceipt(entry: Expense, file: File) {
    if (file.size > 5 * 1024 * 1024) {
      setFormError("Receipts must be 5 MB or smaller.");
      return;
    }
    if (!confirmClosedMonth([entry.spentOn], closedMonths)) return;
    setFormError("");
    try {
      await upload(`/api/expenses/${entry.id}/receipt`, file);
      await reload();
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
      className="inline-form receipt-drop"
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
      <IndianDateInput required label="Date" value={spentOn} onChange={setSpentOn} />
      <select required aria-label="Type" value={categoryId} onChange={(event) => setCategoryId(event.target.value)}>
        {data?.categories.map((category) => (
          <option key={category.id} value={category.id}>
            {category.name}
          </option>
        ))}
      </select>
      <input className="grow" aria-label="Note" placeholder="Note" maxLength={400} value={note} onChange={(event) => setNote(event.target.value)} />
      <input ref={amountRef} className="money" inputMode="decimal" required aria-label="Amount in rupees" placeholder="0.00" value={amount} onChange={(event) => setAmount(event.target.value)} />
      <label className="icon-btn" title="Attach a receipt">
        <Icon name="paperclip" />
        <input key={fileKey} className="sr-only" type="file" accept="image/jpeg,image/png,image/webp,application/pdf" onChange={(event) => setReceiptFile(event.target.files?.[0] ?? null)} />
      </label>
      {editingEntry?.receiptName ? <ReceiptLink kind="expenses" id={editingEntry.id} name={editingEntry.receiptName} /> : null}
      {editingEntry?.receiptName ? (
        <button className="text-btn" type="button" onClick={() => void removeReceipt()}>
          Remove
        </button>
      ) : null}
      {receiptFile ? <span className="file-name">{receiptFile.name}</span> : null}
      <EditActions saving={saving} onCancel={resetForm} />
    </form>
  );

  return (
    <div className="page">
      <PageHeader
        title="Expenses"
        lede={loading ? "Loading…" : `${entries.length} ${entries.length === 1 ? "entry" : "entries"} · ${money(total)}${reviewCount ? ` · ${reviewCount} to review` : ""}`}
        action={
          <div className="form-actions">
            <Link className="btn ghost" to="/books/expense-types">
              Expense types
            </Link>
            <Button pressed={repeating} onClick={() => setRepeating((open) => !open)} disabled={loading}>
              Repeat last month
            </Button>
            <Button tone="primary" onClick={beginAdd} disabled={adding}>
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
      {entries.length > 0 ? (
        <div className="expense-tools">
          <div className="window-chips" role="group" aria-label="Show expenses for">
            {(
              [
                ["all", "All"],
                ["today", "Today"],
                ["week", "This week"],
              ] as const
            ).map(([id, label]) => (
              <Button
                key={id}
                size="small"
                pressed={windowId === id}
                onClick={() => {
                  setWindowId(id);
                  setPage(1);
                }}
              >
                {label}
              </Button>
            ))}
          </div>
          <Button size="small" pressed={reviewOnly} onClick={() => { setReviewOnly((value) => !value); setPage(1); }}>
            <Icon name="flag" /> Review{reviewCount ? ` · ${reviewCount}` : ""}
          </Button>
          <LedgerFind active={filtersOn && (query.trim() !== "" || typeId !== "" || from !== "" || to !== "" || reviewOnly)} onClear={clearFilters}>
            <Field label="Search">
              <input aria-label="Search expenses" placeholder="Note, type, or amount" value={query} onChange={(event) => { setQuery(event.target.value); setPage(1); }} />
            </Field>
            <Field label="Type">
              <select aria-label="Filter by type" value={typeId} onChange={(event) => { setTypeId(event.target.value); setPage(1); }}>
                <option value="">All types</option>
                {data?.categories.map((category) => (
                  <option key={category.id} value={category.id}>
                    {category.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="From">
              <IndianDateInput label="From date" value={from} onChange={(value) => { setFrom(value); setPage(1); }} />
            </Field>
            <Field label="To">
              <IndianDateInput label="To date" value={to} onChange={(value) => { setTo(value); setPage(1); }} />
            </Field>
          </LedgerFind>
        </div>
      ) : null}
      {filtersOn && entries.length > 0 ? (
        <p className="filter-count">
          {filtered.length} of {entries.length} · {money(filteredTotal)}
        </p>
      ) : null}
      {typeTotals.length > 0 ? (
        <ul className="type-totals">
          {(showAllTypes || typeId ? typeTotals : typeTotals.slice(0, 3)).map((type) => (
            <li key={type.id}>
              <button
                type="button"
                className={typeId === type.id ? "pressed" : undefined}
                aria-pressed={typeId === type.id}
                onClick={() => {
                  setTypeId((current) => (current === type.id ? "" : type.id));
                  setPage(1);
                }}
              >
                <span>{type.name}</span>
                <b>{money(type.cents)}</b>
              </button>
            </li>
          ))}
          {!typeId && typeTotals.length > 3 ? (
            <li>
              <button type="button" className="more" onClick={() => setShowAllTypes((open) => !open)}>
                {showAllTypes ? "Less" : `More · ${typeTotals.length - 3}`}
              </button>
            </li>
          ) : null}
        </ul>
      ) : null}
      {adding ? <div className="editor-band">{editor}</div> : null}
      {loading ? <p className="empty">Loading expenses…</p> : null}
      {!loading && entries.length === 0 && !adding ? <p className="empty">No expenses yet. Use New expense to add the first one.</p> : null}
      {!loading && entries.length > 0 && filtered.length === 0 ? <p className="empty">No expenses match these filters.</p> : null}
      <div className="month-stack">
        {monthBands.map((band) => (
          <section key={band.month}>
            <header className="month-line">
              <span className="month-title">
                <strong>{formatMonth(band.month)}</strong>
                {closedMonths.includes(band.month) ? <span className="closed-mark">Closed</span> : null}
              </span>
              <b>{money(monthTotals.get(band.month) ?? 0)}</b>
            </header>
            <div className="expense-days">
              {band.days.map((day) => {
                const open = day.entries.some((entry) => entry.id === editing || entry.id === reviewOpen);
                const flagged = day.entries.some((entry) => entry.needsReview);
                const bare = day.entries.find((entry) => !entry.receiptName);
                return (
                  <section
                    key={day.day}
                    className={`day-card${open ? " wide" : ""}${dropDay === day.day ? " drop-ready" : ""}`}
                    onDragOver={(event) => {
                      if (!bare) return;
                      event.preventDefault();
                      setDropDay(day.day);
                    }}
                    onDragLeave={(event) => {
                      if (!event.currentTarget.contains(event.relatedTarget as Node)) setDropDay(null);
                    }}
                    onDrop={(event) => {
                      event.preventDefault();
                      setDropDay(null);
                      if (!bare) return;
                      const file = receiptFileOf(event.dataTransfer.files?.[0]);
                      if (file) void attachReceipt(bare, file);
                      else setFormError("Drop a JPG, PNG, WEBP, or PDF under 5 MB onto a day that still needs a receipt.");
                    }}
                  >
                    <header className={flagged ? "needs-flag" : undefined}>
                      <div className="day-total">
                        <b>{money(day.totalCents)}</b>
                        <span className="day-date">
                          <Icon name="calendar" />
                          {formatDate(day.day)}
                          <span className="day-count">{day.entries.length}</span>
                          {flagged ? (
                            <span className="day-flag" title="Needs review">
                              <Icon name="flag" />
                              <span className="sr-only">Needs review</span>
                            </span>
                          ) : null}
                        </span>
                      </div>
                    </header>
                    <ul>
                      {day.entries.map((entry) =>
                        editing === entry.id ? (
                          <li key={entry.id} className="editor-band">
                            {editor}
                          </li>
                        ) : (
                          <li key={entry.id} className={entry.needsReview ? "needs-review" : undefined}>
                            <div className="day-item">
                              <NoteName name={entry.categoryName} note={entry.note} family={categoryFamily(entry.categoryName)} />
                              <strong>{money(entry.amountCents)}</strong>
                              <span className="day-tools">
                                {entry.receiptName ? (
                                  <ReceiptLink compact kind="expenses" id={entry.id} name={entry.receiptName} />
                                ) : (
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
                                <button className="icon-btn" type="button" aria-label="Edit" title="Edit" onClick={() => beginEdit(entry)}>
                                  <Icon name="pencil" />
                                </button>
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
                    </ul>
                  </section>
                );
              })}
            </div>
          </section>
        ))}
      </div>
      {pageCount > 1 ? (
        <div className="pager">
          <Button size="small" onClick={() => setPage((value) => Math.max(1, value - 1))} disabled={safePage === 1}>
            Previous
          </Button>
          <span>
            Page {safePage} of {pageCount}
          </span>
          <Button size="small" onClick={() => setPage((value) => Math.min(pageCount, value + 1))} disabled={safePage === pageCount}>
            Next
          </Button>
        </div>
      ) : null}
    </div>
  );
}

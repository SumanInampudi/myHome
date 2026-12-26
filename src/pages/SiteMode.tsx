import { useEffect, useMemo, useRef, useState, type FormEvent, type RefObject } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../auth";
import { PhoneNav } from "../components/PhoneNav";
import { ThemePicker } from "../components/ThemePicker";
import { BrandMark } from "../components/ui/BrandMark";
import { api, upload, errorMessage } from "../api";
import { categoryIcon } from "../categoryIcon";
import { paymentIcon } from "../paymentIcon";
import { CountMoney } from "../components/CountMoney";
import { EmptyLeaf } from "../components/EmptyLeaf";
import { flyMoney } from "../components/ledger/moneyFlight";
import { SiteCalendar } from "../components/ledger/SiteCalendar";
import { CategoryLabel } from "../components/NamedLabel";
import { DetailList } from "../components/PeekList";
import { BottomSheet, Icon, RupeeInput, useTitle } from "../components/ui";
import { SheetActions } from "../components/ui/SheetActions";
import { formatDateLong, formatDateShort, money, paiseToInput, shiftISODate, todayISO } from "../format";
import type { Expense, NamedOption } from "../types";
import { useLoad } from "../useLoad";

type ExpensePage = { entries: Expense[]; categories: NamedOption[]; paymentMethods: NamedOption[]; closedMonths: string[] };

const TYPE_CHIP_LIMIT = 3;
const QUICK_AMOUNTS = ["1000", "2000", "5000", "10000"];

function paymentShort(name: string): string {
  const key = name.trim().toLowerCase();
  if (key === "bank transfer" || key === "bank") return "Bank";
  return name;
}

function amountToPaise(value: string): number | null {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return null;
  return Math.round(n * 100);
}

function typeChoices(categories: NamedOption[], frequentTypes: NamedOption[], showAll: boolean, selectedId: string): NamedOption[] {
  const base = showAll ? categories : frequentTypes;
  const selected = categories.find((category) => category.id === selectedId);
  if (selected && !base.some((category) => category.id === selected.id)) return [selected, ...base];
  return base;
}

function SiteExpenseFields({
  amount,
  onAmount,
  paymentMethodId,
  onPayment,
  categoryId,
  onCategory,
  note,
  onNote,
  file,
  onFile,
  fileKey,
  existingReceiptName,
  paymentMethods,
  typeChips,
  hiddenTypeCount,
  showAllTypes,
  onShowAllTypes,
  newTypeOpen,
  onNewTypeOpen,
  newTypeName,
  onNewTypeName,
  creatingType,
  onCreateType,
  amountRef,
  newTypeRef,
  detailsOpen,
  onDetailsOpen,
}: {
  amount: string;
  onAmount: (value: string) => void;
  paymentMethodId: string;
  onPayment: (value: string) => void;
  categoryId: string;
  onCategory: (value: string) => void;
  note: string;
  onNote: (value: string) => void;
  file: File | null;
  onFile: (value: File | null) => void;
  fileKey: number;
  existingReceiptName?: string | null;
  paymentMethods: NamedOption[];
  typeChips: NamedOption[];
  hiddenTypeCount: number;
  showAllTypes: boolean;
  onShowAllTypes: (value: boolean) => void;
  newTypeOpen: boolean;
  onNewTypeOpen: (value: boolean) => void;
  newTypeName: string;
  onNewTypeName: (value: string) => void;
  creatingType: boolean;
  onCreateType: () => void;
  amountRef?: RefObject<HTMLInputElement | null>;
  newTypeRef: RefObject<HTMLInputElement | null>;
  detailsOpen: boolean;
  onDetailsOpen: (value: boolean) => void;
}) {
  return (
    <>
      <section className="site-card" aria-label="Money">
        <div className="site-amount-pay">
          <label className="site-field site-amount-field">
            <span>Amount ₹</span>
            <RupeeInput ref={amountRef} required className="" value={amount} onChange={onAmount} />
          </label>
          <div className="site-pay-pick">
            <span className="site-chip-label">
              Payment <i aria-hidden="true">*</i>
            </span>
            {paymentMethods.length === 0 ? (
              <p className="site-file">No payment methods yet. Add one from Expenses.</p>
            ) : (
              <div className="site-type-chips site-pay-chips" role="group" aria-label="Payment method">
                {paymentMethods.map((method) => {
                  const icon = paymentIcon(method.name);
                  return (
                    <button
                      key={method.id}
                      type="button"
                      className={paymentMethodId === method.id ? "on" : undefined}
                      aria-pressed={paymentMethodId === method.id}
                      aria-label={method.name}
                      title={method.name}
                      onClick={() => onPayment(method.id)}
                    >
                      {icon ? <Icon name={icon} /> : null}
                      <small>{paymentShort(method.name)}</small>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
        <div className="site-quick-amounts" role="group" aria-label="Quick amounts">
          {QUICK_AMOUNTS.map((value) => (
            <button key={value} type="button" onClick={() => onAmount(value)}>
              ₹{Number(value).toLocaleString("en-IN")}
            </button>
          ))}
        </div>
      </section>
      <section className="site-card" aria-label="Spend">
        <div className="site-type-pick">
          <span className="site-chip-label">
            Type <i aria-hidden="true">*</i>
          </span>
          <div className="site-type-chips" role="group" aria-label="Expense type">
            {typeChips.map((category) => (
              <button
                key={category.id}
                type="button"
                className={categoryId === category.id ? "on" : undefined}
                aria-pressed={categoryId === category.id}
                onClick={() => onCategory(category.id)}
              >
                <Icon name={categoryIcon(category.name)} />
                {category.name}
              </button>
            ))}
            {!showAllTypes && hiddenTypeCount > 0 ? (
              <button type="button" className="more" onClick={() => onShowAllTypes(true)}>
                More
              </button>
            ) : null}
            {showAllTypes && hiddenTypeCount > 0 ? (
              <button type="button" className="more" onClick={() => onShowAllTypes(false)}>
                Less
              </button>
            ) : null}
            <button
              type="button"
              className="more"
              aria-expanded={newTypeOpen}
              onClick={() => {
                onNewTypeOpen(!newTypeOpen);
                onNewTypeName("");
              }}
            >
              + New
            </button>
          </div>
          {newTypeOpen ? (
            <div className="site-new-type">
              <input
                ref={newTypeRef}
                maxLength={80}
                placeholder="e.g. Sand"
                value={newTypeName}
                disabled={creatingType}
                aria-label="New type name"
                onChange={(event) => onNewTypeName(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.preventDefault();
                    onCreateType();
                  }
                }}
              />
              <button className="site-btn ghost" type="button" disabled={creatingType} onClick={onCreateType}>
                {creatingType ? "…" : "Add"}
              </button>
            </div>
          ) : null}
        </div>
      </section>
      <section className="site-card" aria-label="Details">
        <button type="button" className="site-details-toggle" aria-expanded={detailsOpen} onClick={() => onDetailsOpen(!detailsOpen)}>
          <span>Note or receipt</span>
          {note || file || existingReceiptName ? <small>Added</small> : null}
        </button>
        {detailsOpen ? (
          <div className="site-details-row">
            <input maxLength={400} placeholder="What was it for?" aria-label="Note" value={note} onChange={(event) => onNote(event.target.value)} />
            <label className="site-receipt-btn" aria-label="Add receipt" title="Add receipt">
              <Icon name="camera" />
              <input key={fileKey} className="sr-only" type="file" accept="image/jpeg,image/png,image/webp,application/pdf" onChange={(event) => onFile(event.target.files?.[0] ?? null)} />
            </label>
            {file ? (
              <span className="site-file">{file.name}</span>
            ) : existingReceiptName ? (
              <span className="site-file">{existingReceiptName}</span>
            ) : null}
          </div>
        ) : null}
      </section>
    </>
  );
}

export function SiteMode() {
  const { data, error, reload } = useLoad(() => api<ExpensePage>("/api/expenses"));
  const [amount, setAmount] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [paymentMethodId, setPaymentMethodId] = useState("");
  const [spentOn, setSpentOn] = useState(todayISO);
  const [calendarMonth, setCalendarMonth] = useState(() => todayISO().slice(0, 7));
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [note, setNote] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [fileKey, setFileKey] = useState(0);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState("");
  const [saved, setSaved] = useState("");
  const [flashId, setFlashId] = useState<string | null>(null);
  const [lockPopId, setLockPopId] = useState<string | null>(null);
  const [dayGlow, setDayGlow] = useState(false);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [sheetMode, setSheetMode] = useState<"add" | "edit" | null>(null);
  const [editDirect, setEditDirect] = useState(false);
  const [sheetAmount, setSheetAmount] = useState("");
  const [sheetCategoryId, setSheetCategoryId] = useState("");
  const [sheetPaymentMethodId, setSheetPaymentMethodId] = useState("");
  const [sheetNote, setSheetNote] = useState("");
  const [sheetFile, setSheetFile] = useState<File | null>(null);
  const [sheetFileKey, setSheetFileKey] = useState(0);
  const [sheetSaving, setSheetSaving] = useState(false);
  const [sheetError, setSheetError] = useState("");
  const [showAllTypes, setShowAllTypes] = useState(false);
  const [newTypeOpen, setNewTypeOpen] = useState(false);
  const [newTypeName, setNewTypeName] = useState("");
  const [sheetShowAllTypes, setSheetShowAllTypes] = useState(false);
  const [sheetNewTypeOpen, setSheetNewTypeOpen] = useState(false);
  const [sheetNewTypeName, setSheetNewTypeName] = useState("");
  const [creatingType, setCreatingType] = useState(false);
  const [detailsOpen, setDetailsOpen] = useState(true);
  const [sheetDetailsOpen, setSheetDetailsOpen] = useState(true);
  const [linesOpen, setLinesOpen] = useState(false);
  const amountRef = useRef<HTMLInputElement>(null);
  const newTypeRef = useRef<HTMLInputElement>(null);
  const sheetAmountRef = useRef<HTMLInputElement>(null);
  const sheetNewTypeRef = useRef<HTMLInputElement>(null);
  const { user } = useAuth();
  useTitle("Site mode · My Pocket");

  const today = todayISO();
  const isToday = spentOn === today;
  const categories = useMemo(() => {
    const list = data?.categories ?? [];
    return [...list].sort((a, b) => a.name.localeCompare(b.name, "en", { sensitivity: "base" }));
  }, [data]);
  const paymentMethods = data?.paymentMethods ?? [];
  const frequentTypes = useMemo(() => {
    const used = [...(data?.categories ?? [])]
      .filter((category) => category.entryCount > 0)
      .sort((a, b) => b.entryCount - a.entryCount || a.name.localeCompare(b.name));
    const pool = used.length > 0 ? used : categories;
    return pool.slice(0, TYPE_CHIP_LIMIT);
  }, [data?.categories, categories]);
  const typeChips = useMemo(
    () => typeChoices(categories, frequentTypes, showAllTypes, categoryId),
    [categories, frequentTypes, showAllTypes, categoryId],
  );
  const sheetTypeChips = useMemo(
    () => typeChoices(categories, frequentTypes, sheetShowAllTypes, sheetCategoryId),
    [categories, frequentTypes, sheetShowAllTypes, sheetCategoryId],
  );
  const hiddenTypeCount = Math.max(0, categories.length - frequentTypes.length);
  const dayLines = useMemo(
    () =>
      (data?.entries ?? [])
        .filter((entry) => entry.spentOn === spentOn)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    [data?.entries, spentOn],
  );
  const dayTotal = dayLines.reduce((sum, entry) => sum + entry.amountCents, 0);
  const spendByDay = useMemo(() => {
    const map = new Map<string, { count: number; totalCents: number }>();
    for (const entry of data?.entries ?? []) {
      const current = map.get(entry.spentOn) ?? { count: 0, totalCents: 0 };
      current.count += 1;
      current.totalCents += entry.amountCents;
      map.set(entry.spentOn, current);
    }
    return map;
  }, [data?.entries]);
  const detail = detailId ? data?.entries.find((entry) => entry.id === detailId) ?? null : null;
  const sheetOpen = sheetMode === "add" || Boolean(detail);
  const editingEntry = sheetMode === "edit" ? detail : null;

  useEffect(() => {
    setCalendarMonth(spentOn.slice(0, 7));
  }, [spentOn]);

  function closeSheets() {
    setDetailId(null);
    setSheetMode(null);
    setEditDirect(false);
    setSheetError("");
    setSheetNewTypeOpen(false);
    setSheetNewTypeName("");
  }

  function openLine(entry: Expense) {
    setDetailId(entry.id);
    if (!isToday && !entry.locked) {
      setEditDirect(true);
      beginEdit(entry);
      return;
    }
    setEditDirect(false);
    setSheetMode(null);
  }

  function selectDay(day: string) {
    setSpentOn(day);
    setSaved("");
    setCalendarOpen(false);
    closeSheets();
    setDayGlow(true);
    window.setTimeout(() => setDayGlow(false), 700);
  }

  function openCalendar() {
    setCalendarMonth(spentOn.slice(0, 7));
    setCalendarOpen(true);
  }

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

  useEffect(() => {
    if (newTypeOpen) newTypeRef.current?.focus({ preventScroll: true });
  }, [newTypeOpen]);

  useEffect(() => {
    if (sheetNewTypeOpen) sheetNewTypeRef.current?.focus({ preventScroll: true });
  }, [sheetNewTypeOpen]);

  function resetDraft(keepDate = true) {
    setAmount("");
    setNote("");
    setFile(null);
    setFileKey((key) => key + 1);
    setNewTypeOpen(false);
    setNewTypeName("");
    setDetailsOpen(true);
    if (!keepDate) setSpentOn(todayISO());
  }

  function clearForm() {
    resetDraft(true);
    setCategoryId("");
    setPaymentMethodId("");
    setFormError("");
    setSaved("");
  }

  function resetSheetDraft() {
    setSheetAmount("");
    setSheetCategoryId("");
    setSheetPaymentMethodId("");
    setSheetNote("");
    setSheetFile(null);
    setSheetFileKey((key) => key + 1);
    setSheetShowAllTypes(false);
    setSheetNewTypeOpen(false);
    setSheetNewTypeName("");
    setSheetDetailsOpen(true);
    setSheetError("");
  }

  function openAdd() {
    resetSheetDraft();
    setDetailId(null);
    setSheetMode("add");
    window.setTimeout(() => sheetAmountRef.current?.focus({ preventScroll: true }), 80);
  }

  async function lockExpense(entry: Expense) {
    if (entry.locked) return;
    if (!window.confirm("Lock this expense? It cannot be changed after that.")) return;
    setFormError("");
    try {
      await api(`/api/expenses/${entry.id}/lock`, { method: "POST", body: "{}" });
      setLockPopId(entry.id);
      closeSheets();
      await reload({ silent: true });
      window.setTimeout(() => setLockPopId((id) => (id === entry.id ? null : id)), 720);
    } catch (err) {
      setFormError(errorMessage(err, "Could not lock that expense."));
    }
  }

  function beginEdit(entry: Expense) {
    if (entry.locked) {
      setSheetError("That expense is locked and cannot be changed.");
      return;
    }
    setSheetAmount(paiseToInput(entry.amountCents));
    setSheetCategoryId(entry.categoryId);
    setSheetPaymentMethodId(entry.paymentMethodId ?? "");
    setSheetNote(entry.note);
    setSheetFile(null);
    setSheetFileKey((key) => key + 1);
    setSheetShowAllTypes(false);
    setSheetNewTypeOpen(false);
    setSheetNewTypeName("");
    setSheetDetailsOpen(true);
    setSheetError("");
    setSheetMode("edit");
    window.setTimeout(() => sheetAmountRef.current?.focus({ preventScroll: true }), 80);
  }

  function findDuplicate(paise: number, category: string, ignoreId: string | null): Expense | undefined {
    return (data?.entries ?? []).find(
      (entry) =>
        entry.id !== ignoreId &&
        entry.spentOn === spentOn &&
        entry.categoryId === category &&
        entry.amountCents === paise,
    );
  }

  async function createType(target: "page" | "sheet") {
    const name = (target === "sheet" ? sheetNewTypeName : newTypeName).trim();
    const setError = target === "sheet" ? setSheetError : setFormError;
    if (name.length < 2) {
      setError("Enter a type name (at least 2 characters).");
      return;
    }
    setCreatingType(true);
    setError("");
    try {
      const created = await api<{ id: string; name: string }>("/api/expense-categories", {
        method: "POST",
        body: JSON.stringify({ name }),
      });
      if (target === "sheet") {
        setSheetCategoryId(created.id);
        setSheetNewTypeOpen(false);
        setSheetNewTypeName("");
        setSheetShowAllTypes(true);
      } else {
        setCategoryId(created.id);
        setNewTypeOpen(false);
        setNewTypeName("");
        setShowAllTypes(true);
      }
      await reload({ silent: true });
    } catch (err) {
      setError(errorMessage(err, "Could not add that type."));
    } finally {
      setCreatingType(false);
    }
  }

  async function saveExpense(options: {
    editingId: string | null;
    amount: string;
    categoryId: string;
    paymentMethodId: string;
    note: string;
    file: File | null;
    spentOn: string;
  }): Promise<{ entry: Expense; receiptNote: string }> {
    if (!options.categoryId) throw new Error("Choose a type.");
    if (!options.paymentMethodId) throw new Error("Choose a payment method.");
    if (options.file && options.file.size > 5 * 1024 * 1024) throw new Error("Receipts must be 5 MB or smaller.");
    const paise = amountToPaise(options.amount);
    if (paise == null) throw new Error("Enter an amount.");
    const duplicate = findDuplicate(paise, options.categoryId, options.editingId);
    if (duplicate) {
      const same = `${money(duplicate.amountCents)} · ${duplicate.categoryName}`;
      const when = options.spentOn === today ? "today" : formatDateLong(options.spentOn);
      if (!window.confirm(`Already saved ${when}: ${same}. ${options.editingId ? "Save anyway?" : "Add anyway?"}`)) {
        throw new Error("cancelled");
      }
    }
    const entry = await api<Expense>(options.editingId ? `/api/expenses/${options.editingId}` : "/api/expenses", {
      method: options.editingId ? "PATCH" : "POST",
      body: JSON.stringify({
        amount: options.amount,
        spentOn: options.spentOn,
        note: options.note,
        categoryId: options.categoryId,
        paymentMethodId: options.paymentMethodId,
      }),
    });
    let receiptNote = "";
    if (options.file) {
      try {
        await upload(`/api/expenses/${entry.id}/receipt`, options.file);
      } catch (err) {
        receiptNote = ` The receipt did not upload: ${errorMessage(err)}`;
      }
    }
    return { entry, receiptNote };
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setFormError("");
    setSaved("");
    try {
      const launch = amountRef.current?.getBoundingClientRect() ?? null;
      const { entry, receiptNote } = await saveExpense({
        editingId: null,
        amount,
        categoryId,
        paymentMethodId,
        note,
        file,
        spentOn,
      });
      setSaved(`Saved ${money(entry.amountCents)} · ${entry.categoryName} · ${entry.paymentMethodName || "—"}.${receiptNote}`);
      resetDraft(true);
      setLinesOpen(true);
      await reload({ silent: true });
      setFlashId(entry.id);
      window.setTimeout(() => setFlashId((current) => (current === entry.id ? null : current)), 2400);
      if (launch) flyMoney(launch, entry.amountCents, ["[data-site-total]"]);
      amountRef.current?.scrollIntoView({ block: "center", behavior: "smooth" });
      amountRef.current?.focus({ preventScroll: true });
    } catch (err) {
      if (!(err instanceof Error && err.message === "cancelled")) {
        setFormError(errorMessage(err, "Could not save that expense."));
      }
    } finally {
      setSaving(false);
    }
  }

  async function onSheetSubmit(event: FormEvent) {
    event.preventDefault();
    setSheetSaving(true);
    setSheetError("");
    try {
      const editingId = sheetMode === "edit" ? detailId : null;
      const { entry, receiptNote } = await saveExpense({
        editingId,
        amount: sheetAmount,
        categoryId: sheetCategoryId,
        paymentMethodId: sheetPaymentMethodId,
        note: sheetNote,
        file: sheetFile,
        spentOn: editingEntry?.spentOn ?? spentOn,
      });
      const verb = editingId ? "Updated" : "Saved";
      setSaved(`${verb} ${money(entry.amountCents)} · ${entry.categoryName} · ${entry.paymentMethodName || "—"}.${receiptNote}`);
      closeSheets();
      resetSheetDraft();
      await reload({ silent: true });
      setFlashId(entry.id);
      window.setTimeout(() => setFlashId((current) => (current === entry.id ? null : current)), 2400);
    } catch (err) {
      if (!(err instanceof Error && err.message === "cancelled")) {
        setSheetError(errorMessage(err, sheetMode === "edit" ? "Could not save those changes." : "Could not save that expense."));
      }
    } finally {
      setSheetSaving(false);
    }
  }

  const sheetTitle = sheetMode === "add" ? "Add expense" : sheetMode === "edit" ? "Edit expense" : detail ? money(detail.amountCents) : "Expense";

  return (
    <div className="site-mode">
      <header className="site-top">
        <span className="site-brand">
          <BrandMark />
          My Pocket
        </span>
        <span className="site-user">{user?.name}</span>
        <ThemePicker />
        <Link to="/books" className="site-back" aria-label="Back to books" title="Back to books">
          <Icon name="back" />
          <span>Books</span>
        </Link>
      </header>
      {error ? <p className="site-alert">{error}</p> : null}
      <div className="site-daybar">
        <button type="button" className="site-cal-nav" aria-label="Previous day" onClick={() => selectDay(shiftISODate(spentOn, -1))}>
          <Icon name="prev" />
        </button>
        <button type="button" className="site-date-readout" aria-haspopup="dialog" aria-expanded={calendarOpen} onClick={openCalendar}>
          <span>{formatDateShort(spentOn)}</span>
          <Icon name="calendar" />
        </button>
        <button type="button" className="site-cal-nav" aria-label="Next day" onClick={() => selectDay(shiftISODate(spentOn, 1))}>
          <Icon name="next" />
        </button>
        {!isToday ? (
          <button type="button" className="site-cal-today" onClick={() => selectDay(today)}>
            Today
          </button>
        ) : null}
      </div>
      {isToday ? (
        <form id="site-expense-form" className="site-form" onSubmit={(event) => void onSubmit(event)}>
          <SiteExpenseFields
            amount={amount}
            onAmount={setAmount}
            paymentMethodId={paymentMethodId}
            onPayment={setPaymentMethodId}
            categoryId={categoryId}
            onCategory={setCategoryId}
            note={note}
            onNote={setNote}
            file={file}
            onFile={setFile}
            fileKey={fileKey}
            paymentMethods={paymentMethods}
            typeChips={typeChips}
            hiddenTypeCount={hiddenTypeCount}
            showAllTypes={showAllTypes}
            onShowAllTypes={setShowAllTypes}
            newTypeOpen={newTypeOpen}
            onNewTypeOpen={setNewTypeOpen}
            newTypeName={newTypeName}
            onNewTypeName={setNewTypeName}
            creatingType={creatingType}
            onCreateType={() => void createType("page")}
            amountRef={amountRef}
            newTypeRef={newTypeRef}
            detailsOpen={detailsOpen}
            onDetailsOpen={setDetailsOpen}
          />
          {formError ? <p className="site-alert">{formError}</p> : null}
          {saved ? (
            <p className="site-saved">
              <Icon name="check" /> {saved}
            </p>
          ) : null}
          <div className="site-form-actions">
            <button className="site-clear" type="button" aria-label="Clear the form" title="Clear the form" disabled={saving} onClick={clearForm}>
              <Icon name="refresh" />
              Clear
            </button>
            <button className="site-save" type="submit" disabled={saving || !categoryId || !paymentMethodId}>
              <Icon name="save" />
              {saving ? "Saving…" : "Save"}
            </button>
          </div>
        </form>
      ) : null}
      {!isToday && formError ? <p className="site-alert">{formError}</p> : null}
      {!isToday && saved ? (
        <p className="site-saved">
          <Icon name="check" /> {saved}
        </p>
      ) : null}
      <section className={dayGlow ? "site-lines site-card day-glow" : "site-lines site-card"}>
        {isToday ? (
          <button type="button" className="site-total-toggle" aria-expanded={linesOpen} onClick={() => setLinesOpen((open) => !open)}>
            <span>
              Today's lines
              {dayLines.length > 0 ? ` · ${dayLines.length}` : ""}
            </span>
            <b data-site-total>
              <CountMoney cents={dayTotal} />
            </b>
          </button>
        ) : (
          <div className="site-lines-head">
            <h2>
              {`${formatDateLong(spentOn)} lines`}
              {dayLines.length > 0 ? ` · ${dayLines.length}` : ""}
            </h2>
            <button className="icon-btn" type="button" aria-label="Add expense" title="Add expense" onClick={openAdd}>
              <Icon name="plus" />
            </button>
          </div>
        )}
        {!isToday || linesOpen ? (
        <ul>
          {!isToday ? (
            <li className="site-total-row">
              <span>Total</span>
              <b data-site-total>
                <CountMoney cents={dayTotal} />
              </b>
            </li>
          ) : null}
          {dayLines.length === 0 ? (
            <li className="site-empty-line">
              <EmptyLeaf>{isToday ? "Nothing yet today." : "Nothing on this date."}</EmptyLeaf>
            </li>
          ) : null}
          {dayLines.map((entry) => {
            const payIcon = paymentIcon(entry.paymentMethodName);
            return (
              <li key={entry.id} className={flashId === entry.id ? "flash slide-in" : undefined}>
                <div className="site-line">
                  <span>
                    <span className="site-line-head">
                      {entry.receiptName && entry.receiptType?.startsWith("image/") ? (
                        <img className="site-line-thumb" src={`/api/expenses/${entry.id}/receipt`} alt="" />
                      ) : null}
                      <button
                        type="button"
                        className="site-line-open"
                        onClick={() => openLine(entry)}
                        aria-label={`${entry.categoryName} ${money(entry.amountCents)}`}
                      >
                        <Icon name={categoryIcon(entry.categoryName)} />
                        <span className="site-line-name">{entry.categoryName}</span>
                      </button>
                      {payIcon ? (
                        <span className="site-tiny-icon" title={entry.paymentMethodName} aria-label={entry.paymentMethodName}>
                          <Icon name={payIcon} />
                        </span>
                      ) : null}
                      {entry.receiptName ? (
                        <span className="site-tiny-icon" title={entry.receiptName} aria-label="Receipt">
                          <Icon name="paperclip" />
                        </span>
                      ) : null}
                      {entry.locked ? (
                        <span className={lockPopId === entry.id ? "site-tiny-icon lock-locked lock-pop" : "site-tiny-icon lock-locked"} title="Locked" aria-label="Locked">
                          <Icon name="lock" />
                        </span>
                      ) : (
                        <button
                          className="site-tiny-icon lock-open"
                          type="button"
                          aria-label="Lock"
                          title="Lock"
                          onClick={() => void lockExpense(entry)}
                        >
                          <Icon name="unlock" />
                        </button>
                      )}
                    </span>
                    <button
                      type="button"
                      className="site-line-open"
                      onClick={() => openLine(entry)}
                    >
                      <small className="site-line-meta">
                        {entry.note
                          ? !payIcon && entry.paymentMethodName
                            ? `${entry.paymentMethodName} · ${entry.note}`
                            : entry.note
                          : !payIcon && entry.paymentMethodName
                            ? entry.paymentMethodName
                            : "No note"}
                      </small>
                    </button>
                  </span>
                  <button
                    type="button"
                    className="site-line-amt"
                    onClick={() => openLine(entry)}
                  >
                    {money(entry.amountCents)}
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
        ) : null}
      </section>
      <BottomSheet
        open={sheetOpen}
        title={sheetTitle}
        onClose={closeSheets}
      >
        {sheetMode === "add" || sheetMode === "edit" ? (
          <form className="site-form site-sheet-form" onSubmit={(event) => void onSheetSubmit(event)}>
            <SiteExpenseFields
              amount={sheetAmount}
              onAmount={setSheetAmount}
              paymentMethodId={sheetPaymentMethodId}
              onPayment={setSheetPaymentMethodId}
              categoryId={sheetCategoryId}
              onCategory={setSheetCategoryId}
              note={sheetNote}
              onNote={setSheetNote}
              file={sheetFile}
              onFile={setSheetFile}
              fileKey={sheetFileKey}
              existingReceiptName={editingEntry?.receiptName}
              paymentMethods={paymentMethods}
              typeChips={sheetTypeChips}
              hiddenTypeCount={hiddenTypeCount}
              showAllTypes={sheetShowAllTypes}
              onShowAllTypes={setSheetShowAllTypes}
              newTypeOpen={sheetNewTypeOpen}
              onNewTypeOpen={setSheetNewTypeOpen}
              newTypeName={sheetNewTypeName}
              onNewTypeName={setSheetNewTypeName}
              creatingType={creatingType}
              onCreateType={() => void createType("sheet")}
              amountRef={sheetAmountRef}
              newTypeRef={sheetNewTypeRef}
              detailsOpen={sheetDetailsOpen}
              onDetailsOpen={setSheetDetailsOpen}
            />
            {sheetError ? <p className="site-alert">{sheetError}</p> : null}
            <SheetActions
              saving={sheetSaving}
              onCancel={() => {
                if (sheetMode === "edit" && !editDirect) {
                  setSheetMode(null);
                  setSheetError("");
                  return;
                }
                closeSheets();
              }}
              actionLabel={sheetMode === "edit" ? "Save changes" : "Add expense"}
              actionIcon={sheetMode === "edit" ? "check" : "plus"}
            />
          </form>
        ) : detail ? (
          <div className="detail-sheet">
            {detail.receiptName ? (
              <a className="detail-receipt" href={`/api/expenses/${detail.id}/receipt`} target="_blank" rel="noreferrer">
                {detail.receiptType?.startsWith("image/") ? (
                  <img src={`/api/expenses/${detail.id}/receipt`} alt={`Receipt ${detail.receiptName}`} />
                ) : (
                  <span>{detail.receiptName}</span>
                )}
              </a>
            ) : null}
            <DetailList
              rows={[
                { label: "Type", value: <CategoryLabel name={detail.categoryName} /> },
                { label: "Payment", value: detail.paymentMethodName || "—" },
                { label: "Date", value: formatDateLong(detail.spentOn) },
                { label: "Note", value: detail.note || "—" },
                { label: "Entered by", value: detail.enteredByName },
                { label: "Lock", value: detail.locked ? "Locked" : "Open" },
              ]}
            />
            <div className="detail-actions">
              {detail.locked ? (
                <span className="icon-btn lock-locked" title="Locked" aria-label="Locked">
                  <Icon name="lock" />
                </span>
              ) : (
                <>
                  <button className="icon-btn lock-open" type="button" aria-label="Lock" title="Lock" onClick={() => void lockExpense(detail)}>
                    <Icon name="unlock" />
                  </button>
                  <button className="icon-btn" type="button" aria-label={`Edit ${detail.categoryName}`} title="Edit" onClick={() => { setEditDirect(false); beginEdit(detail); }}>
                    <Icon name="pencil" />
                  </button>
                </>
              )}
            </div>
          </div>
        ) : null}
      </BottomSheet>
      <BottomSheet open={calendarOpen} title="Choose a date" onClose={() => setCalendarOpen(false)}>
        <SiteCalendar
          month={calendarMonth}
          today={today}
          selectedDay={spentOn}
          spendByDay={spendByDay}
          onMonthChange={setCalendarMonth}
          onSelectDay={selectDay}
        />
      </BottomSheet>
      <PhoneNav />
    </div>
  );
}

import { useEffect, useMemo, useRef, useState, type DragEvent, type FormEvent, type RefObject } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { banksOf, BankChips, CASH_ACCOUNT, isCashMethod, lastBank, rememberBank, type Account, type AccountList } from "../accounts";
import { api, upload, errorMessage } from "../api";
import { askConfirm } from "../confirm";
import { categoryIcon } from "../categoryIcon";
import { paymentIcon } from "../paymentIcon";
import { confirmClosedMonth, SaveCancelled } from "../closedMonth";
import { CountMoney } from "../components/CountMoney";
import { EmptyLeaf } from "../components/EmptyLeaf";
import { flyMoney } from "../components/ledger/moneyFlight";
import { ReviewThread } from "../components/ledger/ReviewThread";
import { SiteCalendar } from "../components/ledger/SiteCalendar";
import { CategoryLabel } from "../components/NamedLabel";
import { DetailList } from "../components/PeekList";
import { BottomSheet, Icon, IndianDateInput, RupeeInput, useTitle } from "../components/ui";
import { SheetActions } from "../components/ui/SheetActions";
import { formatDateLong, formatDateShort, formatDateTime, money, paiseToInput, shiftISODate, todayISO } from "../format";
import type { Expense, NamedOption, Revenue } from "../types";
import { useLoad } from "../useLoad";

type ExpensePage = { entries: Expense[]; categories: NamedOption[]; paymentMethods: NamedOption[]; closedMonths: string[] };
type RevenuePage = { entries: Revenue[] };

const TYPE_CHIP_LIMIT = 3;
const QUICK_AMOUNTS = ["1000", "2000", "5000", "10000"];
const RECEIPT_TYPES = ["image/jpeg", "image/png", "image/webp", "application/pdf"];

function paymentShort(name: string): string {
  const key = name.trim().toLowerCase();
  if (key === "bank transfer" || key === "bank") return "Bank";
  return name;
}

type Pocket = { accounts: Account[]; methods: NamedOption[]; bankId: string; previous?: { cents: number; accountId: string } };

function PocketLine({ pocket, amount, methodId }: { pocket: Pocket; amount: string; methodId: string }) {
  const { accounts, methods, bankId, previous } = pocket;
  const banks = banksOf(accounts);
  const cashAccount = accounts.find((account) => account.id === CASH_ACCOUNT);
  const method = methods.find((row) => row.id === methodId);
  if (!method) {
    const bankText =
      banks.length > 1
        ? banks.map((bank) => `${bank.name} ${money(bank.balanceCents)}`).join(" · ")
        : `Bank ${money(banks[0]?.balanceCents ?? 0)}`;
    return (
      <p className="site-funds" data-site-funds>
        Cash {money(cashAccount?.balanceCents ?? 0)} · {bankText}
      </p>
    );
  }
  const cash = isCashMethod(method.name);
  const account = cash ? cashAccount : (banks.find((bank) => bank.id === bankId) ?? banks[0]);
  if (!account) return null;
  const where = banks.length > 1 ? account.name : "the bank";
  const room = account.balanceCents + (previous && previous.accountId === account.id ? previous.cents : 0);
  const paise = amountToPaise(amount);
  let text: string;
  let short = false;
  if (paise == null) text = cash ? `${money(room)} cash on hand` : `${money(room)} in ${where}`;
  else if (paise <= room) text = cash ? `${money(room - paise)} cash left after this` : `${money(room - paise)} left in ${where} after this`;
  else {
    short = true;
    text = `${money(paise - room)} more than your ${cash ? "cash on hand" : banks.length > 1 ? `${account.name} balance` : "bank balance"}`;
  }
  return (
    <p className={short ? "site-funds short" : "site-funds"} aria-live="polite" data-site-funds>
      {text}
    </p>
  );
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

function receiptFileOf(file: File | undefined | null): File | null {
  if (!file) return null;
  if (!RECEIPT_TYPES.includes(file.type) || file.size > 5 * 1024 * 1024) return null;
  return file;
}

function receiptDrop(onFile: (file: File) => void, onError: (message: string) => void) {
  return {
    onDragOver(event: DragEvent<HTMLFormElement>) {
      if (!event.dataTransfer.types.includes("Files")) return;
      event.preventDefault();
      event.currentTarget.classList.add("dragging");
    },
    onDragLeave(event: DragEvent<HTMLFormElement>) {
      event.currentTarget.classList.remove("dragging");
    },
    onDrop(event: DragEvent<HTMLFormElement>) {
      if (!event.dataTransfer.types.includes("Files")) return;
      event.preventDefault();
      event.currentTarget.classList.remove("dragging");
      const file = receiptFileOf(event.dataTransfer.files?.[0]);
      if (file) onFile(file);
      else onError("Drop a JPG, PNG, WEBP, or PDF under 5 MB.");
    },
  };
}

function NewOptionRow({
  inputRef,
  placeholder,
  label,
  value,
  onChange,
  busy,
  onCreate,
}: {
  inputRef: RefObject<HTMLInputElement | null>;
  placeholder: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  busy: boolean;
  onCreate: () => void;
}) {
  return (
    <div className="site-new-type">
      <input
        ref={inputRef}
        maxLength={80}
        placeholder={placeholder}
        value={value}
        disabled={busy}
        aria-label={label}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            onCreate();
          }
        }}
      />
      <button className="site-btn ghost" type="button" disabled={busy} onClick={onCreate}>
        {busy ? "…" : "Add"}
      </button>
    </div>
  );
}

function SiteExpenseFields({
  date,
  onDate,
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
  existingReceipt,
  onRemoveReceipt,
  paymentMethods,
  typeChips,
  hiddenTypeCount,
  showAllTypes,
  onShowAllTypes,
  newTypeOpen,
  onNewTypeOpen,
  newTypeName,
  onNewTypeName,
  newPayOpen,
  onNewPayOpen,
  newPayName,
  onNewPayName,
  creating,
  onCreateType,
  onCreatePay,
  amountRef,
  newTypeRef,
  newPayRef,
  detailsOpen,
  onDetailsOpen,
  pocket,
  onBank,
}: {
  pocket?: Pocket;
  onBank?: (id: string) => void;
  date?: string;
  onDate?: (value: string) => void;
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
  existingReceipt?: { id: string; name: string } | null;
  onRemoveReceipt?: () => void;
  paymentMethods: NamedOption[];
  typeChips: NamedOption[];
  hiddenTypeCount: number;
  showAllTypes: boolean;
  onShowAllTypes: (value: boolean) => void;
  newTypeOpen: boolean;
  onNewTypeOpen: (value: boolean) => void;
  newTypeName: string;
  onNewTypeName: (value: string) => void;
  newPayOpen: boolean;
  onNewPayOpen: (value: boolean) => void;
  newPayName: string;
  onNewPayName: (value: string) => void;
  creating: boolean;
  onCreateType: () => void;
  onCreatePay: () => void;
  amountRef?: RefObject<HTMLInputElement | null>;
  newTypeRef: RefObject<HTMLInputElement | null>;
  newPayRef: RefObject<HTMLInputElement | null>;
  detailsOpen: boolean;
  onDetailsOpen: (value: boolean) => void;
}) {
  return (
    <>
      {date !== undefined && onDate ? (
        <section className="site-card" aria-label="Date">
          <label className="site-field site-date-field">
            <span>
              Date <i aria-hidden="true">*</i>
            </span>
            <IndianDateInput required label="Date" value={date} onChange={onDate} />
          </label>
        </section>
      ) : null}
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
              <button
                type="button"
                className="more"
                aria-expanded={newPayOpen}
                aria-label="New payment method"
                title="New payment method"
                onClick={() => {
                  onNewPayOpen(!newPayOpen);
                  onNewPayName("");
                }}
              >
                <Icon name="plus" />
              </button>
            </div>
          </div>
        </div>
        {pocket && onBank && banksOf(pocket.accounts).length > 1 && paymentMethods.some((method) => method.id === paymentMethodId && !isCashMethod(method.name)) ? (
          <BankChips banks={banksOf(pocket.accounts)} value={pocket.bankId} onChange={onBank} label="Which bank" />
        ) : null}
        {pocket ? <PocketLine pocket={pocket} amount={amount} methodId={paymentMethodId} /> : null}
        {newPayOpen ? (
          <NewOptionRow
            inputRef={newPayRef}
            placeholder="e.g. Card"
            label="New payment method name"
            value={newPayName}
            onChange={onNewPayName}
            busy={creating}
            onCreate={onCreatePay}
          />
        ) : null}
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
            <NewOptionRow
              inputRef={newTypeRef}
              placeholder="e.g. Sand"
              label="New type name"
              value={newTypeName}
              onChange={onNewTypeName}
              busy={creating}
              onCreate={onCreateType}
            />
          ) : null}
        </div>
      </section>
      <section className="site-card" aria-label="Details">
        <button type="button" className="site-details-toggle" aria-expanded={detailsOpen} onClick={() => onDetailsOpen(!detailsOpen)}>
          <span>Note or receipt</span>
          {note || file || existingReceipt ? <small>Added</small> : null}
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
            ) : existingReceipt ? (
              <span className="site-file site-file-existing">
                <a href={`/api/expenses/${existingReceipt.id}/receipt`} target="_blank" rel="noreferrer">
                  <Icon name="paperclip" /> {existingReceipt.name}
                </a>
                {onRemoveReceipt ? (
                  <button className="text-btn" type="button" onClick={onRemoveReceipt}>
                    Remove
                  </button>
                ) : null}
              </span>
            ) : null}
          </div>
        ) : null}
      </section>
    </>
  );
}

export function Expenses() {
  const { data, error, reload } = useLoad(() => api<ExpensePage>("/api/expenses"));
  const { data: revenueData } = useLoad(() => api<RevenuePage>("/api/revenues"));
  const { data: balances, reload: reloadBalances } = useLoad(() => api<AccountList>("/api/accounts"));
  useEffect(() => {
    if (data) void reloadBalances({ silent: true });
  }, [data, reloadBalances]);
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const focusId = searchParams.get("focus");
  const [returnTo, setReturnTo] = useState<string | null>(null);
  const [amount, setAmount] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [paymentMethodId, setPaymentMethodId] = useState("");
  const [bankId, setBankId] = useState("");
  const [sheetBankId, setSheetBankId] = useState("");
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
  const [detailPanel, setDetailPanel] = useState<"review" | "history" | null>(null);
  const [detailError, setDetailError] = useState("");
  const [clipNodId, setClipNodId] = useState<string | null>(null);
  const [sheetMode, setSheetMode] = useState<"add" | "edit" | null>(null);
  const [editDirect, setEditDirect] = useState(false);
  const [sheetSpentOn, setSheetSpentOn] = useState(todayISO);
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
  const [newPayOpen, setNewPayOpen] = useState(false);
  const [newPayName, setNewPayName] = useState("");
  const [sheetShowAllTypes, setSheetShowAllTypes] = useState(false);
  const [sheetNewTypeOpen, setSheetNewTypeOpen] = useState(false);
  const [sheetNewTypeName, setSheetNewTypeName] = useState("");
  const [sheetNewPayOpen, setSheetNewPayOpen] = useState(false);
  const [sheetNewPayName, setSheetNewPayName] = useState("");
  const [creating, setCreating] = useState(false);
  const [detailsOpen, setDetailsOpen] = useState(true);
  const [sheetDetailsOpen, setSheetDetailsOpen] = useState(true);
  const [linesOpen, setLinesOpen] = useState(false);
  const amountRef = useRef<HTMLInputElement>(null);
  const newTypeRef = useRef<HTMLInputElement>(null);
  const newPayRef = useRef<HTMLInputElement>(null);
  const sheetAmountRef = useRef<HTMLInputElement>(null);
  const sheetNewTypeRef = useRef<HTMLInputElement>(null);
  const sheetNewPayRef = useRef<HTMLInputElement>(null);
  useTitle("Expenses · My Pocket");

  const today = todayISO();
  const isToday = spentOn === today;
  const entries = data?.entries ?? [];
  const closedMonths = data?.closedMonths ?? [];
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
      entries
        .filter((entry) => entry.spentOn === spentOn)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    [entries, spentOn],
  );
  const dayTotal = dayLines.reduce((sum, entry) => sum + entry.amountCents, 0);
  const allTotal = entries.reduce((sum, entry) => sum + entry.amountCents, 0);
  const reviewCount = entries.filter((entry) => entry.needsReview).length;
  const dayFlagged = dayLines.filter((entry) => entry.needsReview);
  const flaggedDays = useMemo(() => new Set(entries.filter((entry) => entry.needsReview).map((entry) => entry.spentOn)), [entries]);
  const spendByDay = useMemo(() => {
    const map = new Map<string, { count: number; totalCents: number }>();
    for (const entry of entries) {
      const current = map.get(entry.spentOn) ?? { count: 0, totalCents: 0 };
      current.count += 1;
      current.totalCents += entry.amountCents;
      map.set(entry.spentOn, current);
    }
    return map;
  }, [entries]);
  const revenueByDay = useMemo(() => {
    const map = new Map<string, { count: number; totalCents: number }>();
    for (const entry of revenueData?.entries ?? []) {
      const current = map.get(entry.receivedOn) ?? { count: 0, totalCents: 0 };
      current.count += 1;
      current.totalCents += entry.amountCents;
      map.set(entry.receivedOn, current);
    }
    return map;
  }, [revenueData?.entries]);
  const detail = detailId ? entries.find((entry) => entry.id === detailId) ?? null : null;
  const sheetOpen = sheetMode === "add" || Boolean(detail);
  const editingEntry = sheetMode === "edit" ? detail : null;
  const accounts = balances?.accounts ?? [];
  const multiBank = banksOf(accounts).length > 1;
  const pocketBase = balances ? { accounts, methods: data?.paymentMethods ?? [] } : null;

  useEffect(() => {
    if (!balances) return;
    const banks = banksOf(balances.accounts);
    if (!banks.some((bank) => bank.id === bankId)) setBankId(lastBank(balances.accounts));
    if (!banks.some((bank) => bank.id === sheetBankId)) setSheetBankId(lastBank(balances.accounts));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when the account list changes
  }, [balances]);

  useEffect(() => {
    setCalendarMonth(spentOn.slice(0, 7));
  }, [spentOn]);

  useEffect(() => {
    if (!data) return;
    window.dispatchEvent(new CustomEvent("evleaf:review-count", { detail: reviewCount }));
  }, [data, reviewCount]);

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
    setSpentOn(target.spentOn);
    setLinesOpen(true);
    setSheetMode(null);
    setEditDirect(false);
    setDetailPanel(null);
    setDetailError("");
    setDetailId(target.id);
    setFlashId(target.id);
    window.setTimeout(() => {
      document.getElementById(`entry-${target.id}`)?.scrollIntoView({ block: "center", behavior: "smooth" });
    }, 80);
    window.setTimeout(() => setFlashId((current) => (current === target.id ? null : current)), 3200);
  }, [focusId, data, searchParams, setSearchParams]);

  function closeSheets() {
    setDetailId(null);
    setSheetMode(null);
    setEditDirect(false);
    setSheetError("");
    setDetailError("");
    setDetailPanel(null);
    setSheetNewTypeOpen(false);
    setSheetNewTypeName("");
    setSheetNewPayOpen(false);
    setSheetNewPayName("");
  }

  function openLine(entry: Expense) {
    setDetailId(entry.id);
    setDetailPanel(null);
    setDetailError("");
    if (!isToday && !entry.locked) {
      setEditDirect(true);
      beginEdit(entry);
      return;
    }
    setEditDirect(false);
    setSheetMode(null);
  }

  function openFirstFlagged() {
    const first = dayFlagged[0];
    if (!first) return;
    if (isToday) setLinesOpen(true);
    setSheetMode(null);
    setEditDirect(false);
    setDetailError("");
    setDetailId(first.id);
    setDetailPanel("review");
    window.setTimeout(() => {
      document.getElementById(`entry-${first.id}`)?.scrollIntoView({ block: "center", behavior: "smooth" });
    }, 80);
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

  useEffect(() => {
    if (newPayOpen) newPayRef.current?.focus({ preventScroll: true });
  }, [newPayOpen]);

  useEffect(() => {
    if (sheetNewPayOpen) sheetNewPayRef.current?.focus({ preventScroll: true });
  }, [sheetNewPayOpen]);

  function resetDraft(keepDate = true) {
    setAmount("");
    setNote("");
    setFile(null);
    setFileKey((key) => key + 1);
    setNewTypeOpen(false);
    setNewTypeName("");
    setNewPayOpen(false);
    setNewPayName("");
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
    setSheetSpentOn(spentOn);
    setSheetAmount("");
    setSheetCategoryId("");
    setSheetPaymentMethodId("");
    setSheetBankId(lastBank(accounts));
    setSheetNote("");
    setSheetFile(null);
    setSheetFileKey((key) => key + 1);
    setSheetShowAllTypes(false);
    setSheetNewTypeOpen(false);
    setSheetNewTypeName("");
    setSheetNewPayOpen(false);
    setSheetNewPayName("");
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
    if (!(await askConfirm({ title: "Lock expense", message: "Lock this expense? It cannot be changed after that.", confirmLabel: "Lock expense", danger: true }))) return;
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
    setSheetSpentOn(entry.spentOn);
    setSheetAmount(paiseToInput(entry.amountCents));
    setSheetCategoryId(entry.categoryId);
    setSheetPaymentMethodId(entry.paymentMethodId ?? "");
    setSheetBankId(banksOf(accounts).some((bank) => bank.id === entry.accountId) ? entry.accountId : lastBank(accounts));
    setSheetNote(entry.note);
    setSheetFile(null);
    setSheetFileKey((key) => key + 1);
    setSheetShowAllTypes(false);
    setSheetNewTypeOpen(false);
    setSheetNewTypeName("");
    setSheetNewPayOpen(false);
    setSheetNewPayName("");
    setSheetDetailsOpen(true);
    setSheetError("");
    setDetailPanel(null);
    setSheetMode("edit");
    window.setTimeout(() => sheetAmountRef.current?.focus({ preventScroll: true }), 80);
  }

  function findDuplicate(paise: number, category: string, day: string, ignoreId: string | null): Expense | undefined {
    return entries.find(
      (entry) =>
        entry.id !== ignoreId &&
        entry.spentOn === day &&
        entry.categoryId === category &&
        entry.amountCents === paise,
    );
  }

  async function createOption(kind: "type" | "payment", target: "page" | "sheet") {
    const sheet = target === "sheet";
    const name = (kind === "type" ? (sheet ? sheetNewTypeName : newTypeName) : sheet ? sheetNewPayName : newPayName).trim();
    const setError = sheet ? setSheetError : setFormError;
    if (name.length < 2) {
      setError(kind === "type" ? "Enter a type name (at least 2 characters)." : "Enter a payment method name (at least 2 characters).");
      return;
    }
    setCreating(true);
    setError("");
    try {
      const created = await api<{ id: string; name: string }>(kind === "type" ? "/api/expense-categories" : "/api/payment-methods", {
        method: "POST",
        body: JSON.stringify({ name }),
      });
      if (kind === "type" && sheet) {
        setSheetCategoryId(created.id);
        setSheetNewTypeOpen(false);
        setSheetNewTypeName("");
        setSheetShowAllTypes(true);
      } else if (kind === "type") {
        setCategoryId(created.id);
        setNewTypeOpen(false);
        setNewTypeName("");
        setShowAllTypes(true);
      } else if (sheet) {
        setSheetPaymentMethodId(created.id);
        setSheetNewPayOpen(false);
        setSheetNewPayName("");
      } else {
        setPaymentMethodId(created.id);
        setNewPayOpen(false);
        setNewPayName("");
      }
      await reload({ silent: true });
    } catch (err) {
      setError(errorMessage(err, kind === "type" ? "Could not add that type." : "Could not add that payment method."));
    } finally {
      setCreating(false);
    }
  }

  async function saveExpense(options: {
    editingId: string | null;
    amount: string;
    categoryId: string;
    paymentMethodId: string;
    bankId: string;
    note: string;
    file: File | null;
    spentOn: string;
  }): Promise<{ entry: Expense; receiptNote: string }> {
    if (!options.spentOn) throw new Error("Choose a date.");
    if (!options.categoryId) throw new Error("Choose a type.");
    if (!options.paymentMethodId) throw new Error("Choose a payment method.");
    if (options.file && options.file.size > 5 * 1024 * 1024) throw new Error("Receipts must be 5 MB or smaller.");
    const paise = amountToPaise(options.amount);
    if (paise == null) throw new Error("Enter an amount.");
    const previous = options.editingId ? entries.find((entry) => entry.id === options.editingId) : undefined;
    if (!(await confirmClosedMonth([options.spentOn, previous?.spentOn ?? ""], closedMonths))) throw new SaveCancelled();
    const duplicate = findDuplicate(paise, options.categoryId, options.spentOn, options.editingId);
    if (duplicate) {
      const same = `${money(duplicate.amountCents)} · ${duplicate.categoryName}`;
      const when = options.spentOn === today ? "today" : formatDateLong(options.spentOn);
      if (!(await askConfirm({ title: "Possible duplicate", message: `Already saved ${when}: ${same}.`, confirmLabel: options.editingId ? "Save anyway" : "Add anyway" }))) {
        throw new SaveCancelled();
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
        accountId: options.bankId,
      }),
    });
    if (entry.accountId !== CASH_ACCOUNT) rememberBank(entry.accountId);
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
        bankId,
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
      if (!(err instanceof SaveCancelled)) {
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
        bankId: sheetBankId,
        note: sheetNote,
        file: sheetFile,
        spentOn: sheetSpentOn,
      });
      const verb = editingId ? "Updated" : "Saved";
      const moved = entry.spentOn !== spentOn ? ` Saved on ${formatDateLong(entry.spentOn)}.` : "";
      setSaved(`${verb} ${money(entry.amountCents)} · ${entry.categoryName} · ${entry.paymentMethodName || "—"}.${moved}${receiptNote}`);
      closeSheets();
      resetSheetDraft();
      await reload({ silent: true });
      setFlashId(entry.id);
      window.setTimeout(() => setFlashId((current) => (current === entry.id ? null : current)), 2400);
    } catch (err) {
      if (!(err instanceof SaveCancelled)) {
        setSheetError(errorMessage(err, sheetMode === "edit" ? "Could not save those changes." : "Could not save that expense."));
      }
    } finally {
      setSheetSaving(false);
    }
  }

  async function removeReceipt(entry: Expense) {
    if (!(await confirmClosedMonth([entry.spentOn], closedMonths))) return;
    if (!(await askConfirm({ title: "Remove receipt", message: "Remove this receipt from the expense?", confirmLabel: "Remove", danger: true }))) return;
    setSheetError("");
    try {
      await api(`/api/expenses/${entry.id}/receipt`, { method: "DELETE" });
      await reload({ silent: true });
    } catch (err) {
      setSheetError(errorMessage(err, "Could not remove that receipt."));
    }
  }

  async function attachReceipt(entry: Expense, picked: File) {
    if (entry.locked) {
      setDetailError("That expense is locked and cannot be changed.");
      return;
    }
    if (!receiptFileOf(picked)) {
      setDetailError("Choose a JPG, PNG, WEBP, or PDF under 5 MB.");
      return;
    }
    if (!(await confirmClosedMonth([entry.spentOn], closedMonths))) return;
    setDetailError("");
    try {
      await upload(`/api/expenses/${entry.id}/receipt`, picked);
      setClipNodId(entry.id);
      await reload({ silent: true });
      window.setTimeout(() => setClipNodId((id) => (id === entry.id ? null : id)), 500);
    } catch (err) {
      setDetailError(errorMessage(err, "Could not attach that receipt."));
    }
  }

  async function addReviewNote(entry: Expense, text: string) {
    if (!(await confirmClosedMonth([entry.spentOn], closedMonths))) throw new SaveCancelled();
    await api(`/api/expenses/${entry.id}/review-notes`, { method: "POST", body: JSON.stringify({ note: text }) });
    await reload({ silent: true });
  }

  async function clearReview(entry: Expense, text: string) {
    if (!(await confirmClosedMonth([entry.spentOn], closedMonths))) throw new SaveCancelled();
    await api(`/api/expenses/${entry.id}/review`, {
      method: "PATCH",
      body: JSON.stringify({ needsReview: false, note: text }),
    });
    await reload({ silent: true });
  }

  const sheetTitle = sheetMode === "add" ? "Add expense" : sheetMode === "edit" ? "Edit expense" : detail ? money(detail.amountCents) : "Expense";
  const historyRows = detail
    ? detail.log.length > 0
      ? detail.log
      : [{ action: "created" as const, actorName: "Unknown", detail: "No log was recorded.", at: "" }]
    : [];

  return (
    <div className="site-mode">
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
        {returnTo ? (
          <button
            type="button"
            className="site-cal-today"
            aria-label="Back to today’s transactions"
            title="Back to Reports"
            onClick={() => {
              const path = returnTo;
              setReturnTo(null);
              navigate(path);
            }}
          >
            <Icon name="back" />
            Back
          </button>
        ) : !isToday ? (
          <button type="button" className="site-cal-today" onClick={() => selectDay(today)}>
            Today
          </button>
        ) : null}
      </div>
      {isToday ? (
        <form
          id="site-expense-form"
          className="site-form receipt-drop"
          onSubmit={(event) => void onSubmit(event)}
          {...receiptDrop((picked) => {
            setFile(picked);
            setDetailsOpen(true);
          }, setFormError)}
        >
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
            newPayOpen={newPayOpen}
            onNewPayOpen={setNewPayOpen}
            newPayName={newPayName}
            onNewPayName={setNewPayName}
            creating={creating}
            onCreateType={() => void createOption("type", "page")}
            onCreatePay={() => void createOption("payment", "page")}
            amountRef={amountRef}
            newTypeRef={newTypeRef}
            newPayRef={newPayRef}
            detailsOpen={detailsOpen}
            onDetailsOpen={setDetailsOpen}
            pocket={pocketBase ? { ...pocketBase, bankId } : undefined}
            onBank={setBankId}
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
        {dayFlagged.length > 0 ? (
          <button type="button" className="site-review-chip" onClick={openFirstFlagged}>
            <Icon name="flag" />
            {dayFlagged.length === 1 ? "1 needs review" : `${dayFlagged.length} need review`}
          </button>
        ) : null}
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
              <li
                key={entry.id}
                id={`entry-${entry.id}`}
                className={[flashId === entry.id ? "flash slide-in" : "", entry.needsReview ? "flagged" : ""].filter(Boolean).join(" ") || undefined}
              >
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
                        <span className={clipNodId === entry.id ? "site-tiny-icon clip-nod" : "site-tiny-icon"} title={entry.receiptName} aria-label="Receipt">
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
                  <span className="site-line-end">
                    {entry.needsReview ? (
                      <span className="site-flag-badge" title="Needs review" aria-label="Needs review">
                        <Icon name="flag" />
                      </span>
                    ) : null}
                    <button
                      type="button"
                      className="site-line-amt"
                      onClick={() => openLine(entry)}
                    >
                      {money(entry.amountCents)}
                    </button>
                  </span>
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
        dialog
        onClose={closeSheets}
        autoFocus={sheetMode == null}
      >
        {sheetMode === "add" || sheetMode === "edit" ? (
          <form
            className="site-form site-sheet-form receipt-drop"
            onSubmit={(event) => void onSheetSubmit(event)}
            {...receiptDrop((picked) => {
              setSheetFile(picked);
              setSheetDetailsOpen(true);
            }, setSheetError)}
          >
            <SiteExpenseFields
              date={sheetSpentOn}
              onDate={setSheetSpentOn}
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
              existingReceipt={editingEntry?.receiptName ? { id: editingEntry.id, name: editingEntry.receiptName } : null}
              onRemoveReceipt={editingEntry ? () => void removeReceipt(editingEntry) : undefined}
              paymentMethods={paymentMethods}
              typeChips={sheetTypeChips}
              hiddenTypeCount={hiddenTypeCount}
              showAllTypes={sheetShowAllTypes}
              onShowAllTypes={setSheetShowAllTypes}
              newTypeOpen={sheetNewTypeOpen}
              onNewTypeOpen={setSheetNewTypeOpen}
              newTypeName={sheetNewTypeName}
              onNewTypeName={setSheetNewTypeName}
              newPayOpen={sheetNewPayOpen}
              onNewPayOpen={setSheetNewPayOpen}
              newPayName={sheetNewPayName}
              onNewPayName={setSheetNewPayName}
              creating={creating}
              onCreateType={() => void createOption("type", "sheet")}
              onCreatePay={() => void createOption("payment", "sheet")}
              amountRef={sheetAmountRef}
              newTypeRef={sheetNewTypeRef}
              newPayRef={sheetNewPayRef}
              detailsOpen={sheetDetailsOpen}
              onDetailsOpen={setSheetDetailsOpen}
              pocket={
                pocketBase
                  ? { ...pocketBase, bankId: sheetBankId, previous: editingEntry ? { cents: editingEntry.amountCents, accountId: editingEntry.accountId } : undefined }
                  : undefined
              }
              onBank={setSheetBankId}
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
                { label: "Payment", value: [detail.paymentMethodName || "—", multiBank && detail.accountId !== CASH_ACCOUNT ? detail.accountName : ""].filter(Boolean).join(" · ") },
                { label: "Date", value: formatDateLong(detail.spentOn) },
                { label: "Note", value: detail.note || "—" },
                { label: "Entered by", value: detail.enteredByName },
                { label: "Lock", value: detail.locked ? "Locked" : "Open" },
                ...(detail.needsReview ? [{ label: "Review", value: "Needs review" }] : []),
              ]}
            />
            {detailError ? <p className="site-alert">{detailError}</p> : null}
            <div className="detail-actions">
              <button
                className={detailPanel === "history" ? "icon-btn active" : "icon-btn"}
                type="button"
                aria-label="History"
                title="History"
                aria-pressed={detailPanel === "history"}
                onClick={() => setDetailPanel((panel) => (panel === "history" ? null : "history"))}
              >
                <Icon name="history" />
              </button>
              <button
                className={detail.needsReview ? "icon-btn flagged" : "icon-btn"}
                type="button"
                aria-label={detail.needsReview ? "Review notes" : "Flag for review"}
                title={detail.needsReview ? "Review notes" : "Flag for review"}
                aria-pressed={detailPanel === "review"}
                onClick={() => setDetailPanel((panel) => (panel === "review" ? null : "review"))}
              >
                <Icon name="flag" />
              </button>
              {!detail.locked && !detail.receiptName ? (
                <label className="icon-btn" title="Attach receipt">
                  <Icon name="paperclip" />
                  <input
                    className="sr-only"
                    type="file"
                    accept="image/jpeg,image/png,image/webp,application/pdf"
                    aria-label="Attach receipt"
                    onChange={(event) => {
                      const picked = event.target.files?.[0];
                      event.target.value = "";
                      if (picked) void attachReceipt(detail, picked);
                    }}
                  />
                </label>
              ) : null}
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
            {detailPanel === "review" ? (
              <ReviewThread
                needsReview={detail.needsReview}
                log={detail.log}
                onSubmit={(text) => addReviewNote(detail, text)}
                onClear={(text) => clearReview(detail, text)}
                onClose={() => setDetailPanel(null)}
              />
            ) : null}
            {detailPanel === "history" ? (
              <div className="site-history">
                <b className="entry-menu-heading">Transaction log</b>
                <ol className="entry-menu-log">
                  {historyRows.map((row, index) => (
                    <li key={`${row.at}-${index}`}>
                      <span>
                        {row.detail.startsWith("Note:") ? "Note" : row.action === "created" ? "Created" : "Modified"} by {row.actorName}
                      </span>
                      {row.at ? <time>{formatDateTime(row.at)}</time> : null}
                      {row.detail ? <p>{row.detail.startsWith("Note:") ? row.detail.slice(5).trim() : row.detail}</p> : null}
                    </li>
                  ))}
                </ol>
              </div>
            ) : null}
          </div>
        ) : null}
      </BottomSheet>
      <BottomSheet open={calendarOpen} title="Choose a date" onClose={() => setCalendarOpen(false)} dialog autoFocus={false}>
        <SiteCalendar
          month={calendarMonth}
          today={today}
          selectedDay={spentOn}
          spendByDay={spendByDay}
          revenueByDay={revenueByDay}
          flaggedDays={flaggedDays}
          onMonthChange={setCalendarMonth}
          onSelectDay={selectDay}
        />
        {data ? (
          <p className="site-cal-summary">
            All expenses: {entries.length} {entries.length === 1 ? "entry" : "entries"} · {money(allTotal)}
            {reviewCount ? ` · ${reviewCount} to review` : ""}
          </p>
        ) : null}
      </BottomSheet>
    </div>
  );
}

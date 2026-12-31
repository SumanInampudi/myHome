import { useSettings } from "../settings";
import { PersonName } from "../components/Avatar";
import { useEffect, useMemo, useRef, useState, type DragEvent, type FormEvent, type RefObject } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { banksOf, BankChips, CARD_METHOD, cardsOf, CASH_ACCOUNT, isCashMethod, lastBank, lastCard, rememberBank, rememberCard, type Account, type AccountList } from "../accounts";
import { api, errorMessage } from "../api";
import { askConfirm } from "../confirm";
import { paymentIcon } from "../paymentIcon";
import { confirmClosedMonth, SaveCancelled } from "../closedMonth";
import { CountMoney } from "../components/CountMoney";
import { EmptyLeaf } from "../components/EmptyLeaf";
import { useDesktop } from "../components/desktop/dock";
import { flyMoney } from "../components/ledger/moneyFlight";
import { QuickExpenses } from "../components/ledger/QuickExpenses";
import { ReceiptDraft, ReceiptGallery, ReceiptInput } from "../components/ledger/ReceiptSet";
import { ReceiptViewer } from "../components/ledger/ReceiptViewer";
import { ReviewThread } from "../components/ledger/ReviewThread";
import { SiteCalendar } from "../components/ledger/SiteCalendar";
import { SpreadField } from "../components/ledger/SpreadField";
import { CategoryBadge, CategoryLabel } from "../components/NamedLabel";
import { ListFind } from "../components/ListFind";
import { DetailList } from "../components/PeekList";
import { SwipeHint } from "../components/SwipeHint";
import { SwipeRow } from "../components/SwipeRow";
import { useUndo } from "../components/UndoToast";
import { BottomSheet, Icon, IndianDateInput, RupeeInput, useTitle } from "../components/ui";
import { SheetActions } from "../components/ui/SheetActions";
import { moneyPlain, maskAmounts, formatDateLong, formatDateShort, formatDateTime, money, paiseToInput, shiftISODate, todayISO } from "../format";
import { deleteReceipt, isImageReceipt, MAX_RECEIPTS, pickReceipts, RECEIPT_ACCEPT, receiptCountLabel, receiptUrl, uploadReceipts } from "../receipts";
import { isSpread, NO_SPREAD, spreadBody, spreadDraftOf, spreadLeft, spreadOfEntry, spreadRange, spreadTag, type SpreadDraft } from "../spread";
import type { Expense, NamedOption, Receipt } from "../types";
import { closeForm, useFormGuard, useUnsaved } from "../unsaved";
import { matchesFind } from "../listFind";
import { swipeBtn } from "../listSwipe";
import { useLoad } from "../useLoad";

type ExpensePage = { entries: Expense[]; categories: NamedOption[]; paymentMethods: NamedOption[]; closedMonths: string[] };
type DayTotals = { in: { date: string; count: number; amountCents: number }[] };

const TYPE_CHIP_LIMIT = 3;

function paymentShort(name: string): string {
  const key = name.trim().toLowerCase();
  if (key === "bank transfer" || key === "bank") return "Bank";
  if (key === "credit card") return "Card";
  return name;
}

type Pocket = { accounts: Account[]; methods: NamedOption[]; bankId: string; cardId: string; previous?: { cents: number; accountId: string } };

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
  if (method.id === CARD_METHOD) {
    const cards = cardsOf(accounts);
    const card = cards.find((row) => row.id === pocket.cardId) ?? cards[0];
    if (!card) return null;
    const before = -card.balanceCents - (previous && previous.accountId === card.id ? previous.cents : 0);
    const spend = amountToPaise(amount);
    const after = before + (spend ?? 0);
    const limit = card.card?.limitCents ?? null;
    const over = limit != null && after > limit;
    const owed = after < 0 ? `${money(-after)} credit on ${card.name}` : `${money(after)} owed on ${card.name}`;
    const text = over
      ? `${owed}${spend == null ? "" : " after this"} · ${money(after - limit)} over the limit`
      : `${owed}${spend == null ? "" : " after this"}${limit != null ? ` · ${money(limit - Math.max(after, 0))} available` : ""}`;
    return (
      <p className={over ? "site-funds short" : "site-funds"} aria-live="polite" data-site-funds>
        {text}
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

function typeChoices(categories: NamedOption[], frequentTypes: NamedOption[], showAll: boolean, selectedId: string, favorites: NamedOption[]): NamedOption[] {
  const base = showAll ? [...favorites, ...categories.filter((category) => !favorites.includes(category))] : frequentTypes;
  const selected = categories.find((category) => category.id === selectedId);
  if (selected && !base.some((category) => category.id === selected.id)) return [selected, ...base];
  return base;
}

function receiptDrop(onFiles: (files: File[]) => void) {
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
      const files = [...(event.dataTransfer.files ?? [])];
      if (files.length) onFiles(files);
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
  files,
  onFiles,
  onDropFile,
  editingEntry,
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
  onCard,
  spread,
  onSpread,
}: {
  pocket?: Pocket;
  onBank?: (id: string) => void;
  onCard?: (id: string) => void;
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
  files: File[];
  onFiles: (value: File[]) => void;
  onDropFile: (index: number) => void;
  editingEntry?: Expense | null;
  onRemoveReceipt?: (receipt: Receipt) => void;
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
  spread: SpreadDraft;
  onSpread: (value: SpreadDraft) => void;
}) {
  const savedReceipts = editingEntry?.receipts ?? [];
  const { quickAmounts } = useSettings();
  const receiptCount = savedReceipts.length + files.length;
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
        {pocket && onCard && paymentMethodId === CARD_METHOD && cardsOf(pocket.accounts).length > 1 ? (
          <BankChips banks={cardsOf(pocket.accounts)} value={pocket.cardId} onChange={onCard} label="Which card" />
        ) : null}
        {pocket && onBank && paymentMethodId !== CARD_METHOD && banksOf(pocket.accounts).length > 1 && paymentMethods.some((method) => method.id === paymentMethodId && !isCashMethod(method.name)) ? (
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
          {quickAmounts.map(String).map((value) => (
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
                <CategoryBadge name={category.name} />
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
          {receiptCount > 1 ? <small>{receiptCountLabel(receiptCount)}</small> : note || receiptCount ? <small>Added</small> : null}
        </button>
        {detailsOpen ? (
          <div className="site-details-row">
            <input maxLength={400} placeholder="What was it for?" aria-label="Note" value={note} onChange={(event) => onNote(event.target.value)} />
            <label className={receiptCount >= MAX_RECEIPTS ? "site-receipt-btn full" : "site-receipt-btn"} title={receiptCount >= MAX_RECEIPTS ? `Up to ${MAX_RECEIPTS} receipts` : "Add receipts"}>
              <Icon name="camera" />
              <ReceiptInput onPick={onFiles} disabled={receiptCount >= MAX_RECEIPTS} />
            </label>
            <ReceiptDraft
              book="expenses"
              entryId={editingEntry?.id}
              saved={savedReceipts}
              onRemoveSaved={onRemoveReceipt}
              files={files}
              onRemoveFile={onDropFile}
              title={editingEntry ? `${editingEntry.categoryName} · ${money(editingEntry.amountCents)}` : "Expense"}
            />
          </div>
        ) : null}
      </section>
      <SpreadField value={spread} onChange={onSpread} day={date ?? editingEntry?.spentOn ?? todayISO()} cents={amountToPaise(amount)} />
    </>
  );
}

export function Expenses() {
  const settings = useSettings();
  const desktop = useDesktop();
  const [saveDone, setSaveDone] = useState(false);
  const { data, error, reload } = useLoad(() => api<ExpensePage>("/api/expenses"));
  const { data: revenueDays } = useLoad(() => api<DayTotals>("/api/day-totals"));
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
  const [paymentMethodId, setPaymentMethodId] = useState(settings.paymentMethodId);
  const [bankId, setBankId] = useState("");
  const [sheetBankId, setSheetBankId] = useState("");
  const [cardId, setCardId] = useState("");
  const [sheetCardId, setSheetCardId] = useState("");
  const [spentOn, setSpentOn] = useState(todayISO);
  const [calendarMonth, setCalendarMonth] = useState(() => todayISO().slice(0, 7));
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [note, setNote] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState("");
  const [saved, setSaved] = useState("");
  const { offerUndo, undoToast } = useUndo(async () => {
    setSaved("");
    await reload({ silent: true });
  });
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
  const [sheetFiles, setSheetFiles] = useState<File[]>([]);
  const [attaching, setAttaching] = useState(false);
  const [receiptViewId, setReceiptViewId] = useState<string | null>(null);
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
  const [spread, setSpread] = useState<SpreadDraft>(NO_SPREAD);
  const [sheetSpread, setSheetSpread] = useState<SpreadDraft>(NO_SPREAD);
  const [quickDay, setQuickDay] = useState<string | null>(null);
  const [linesOpen, setLinesOpen] = useState(settings.linesOpen);
  const [find, setFind] = useState("");
  const receiptPick = useRef<HTMLInputElement>(null);
  const receiptTarget = useRef<Expense | null>(null);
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
  const defaultPayment = paymentMethods.some((method) => method.id === settings.paymentMethodId) ? settings.paymentMethodId : "";
  const favoriteTypes = useMemo(
    () => settings.favoriteTypes.map((id) => categories.find((category) => category.id === id)).filter((category): category is NamedOption => Boolean(category)),
    [settings.favoriteTypes, categories],
  );
  const frequentTypes = useMemo(() => {
    const used = [...(data?.categories ?? [])]
      .filter((category) => category.entryCount > 0)
      .sort((a, b) => b.entryCount - a.entryCount || a.name.localeCompare(b.name));
    const pool = used.length > 0 ? used : categories;
    const rest = pool.filter((category) => !favoriteTypes.some((favorite) => favorite.id === category.id));
    return [...favoriteTypes, ...rest].slice(0, Math.max(TYPE_CHIP_LIMIT, favoriteTypes.length));
  }, [data?.categories, categories, favoriteTypes]);
  const typeChips = useMemo(
    () => typeChoices(categories, frequentTypes, showAllTypes, categoryId, favoriteTypes),
    [categories, frequentTypes, showAllTypes, categoryId, favoriteTypes],
  );
  const sheetTypeChips = useMemo(
    () => typeChoices(categories, frequentTypes, sheetShowAllTypes, sheetCategoryId, favoriteTypes),
    [categories, frequentTypes, sheetShowAllTypes, sheetCategoryId, favoriteTypes],
  );
  const hiddenTypeCount = Math.max(0, categories.length - frequentTypes.length);
  const dayLines = useMemo(
    () =>
      entries
        .filter((entry) => entry.spentOn === spentOn)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    [entries, spentOn],
  );
  const shownLines = useMemo(() => {
    if (!find.trim()) return dayLines;
    return entries
      .filter((entry) =>
        matchesFind(find, [entry.categoryName, entry.note, entry.paymentMethodName, entry.accountName, entry.enteredByName, entry.spentOn, moneyPlain(entry.amountCents)]),
      )
      .sort((a, b) => b.spentOn.localeCompare(a.spentOn) || b.createdAt.localeCompare(a.createdAt));
  }, [dayLines, entries, find]);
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
    for (const day of revenueDays?.in ?? []) {
      map.set(day.date, { count: day.count, totalCents: day.amountCents });
    }
    return map;
  }, [revenueDays?.in]);
  const detail = detailId ? entries.find((entry) => entry.id === detailId) ?? null : null;
  const receiptView = receiptViewId ? entries.find((entry) => entry.id === receiptViewId && entry.receiptName) ?? null : null;
  const sheetOpen = sheetMode === "add" || Boolean(detail);
  const editingEntry = sheetMode === "edit" ? detail : null;
  useUnsaved(Boolean(data) && isToday && Boolean(amount || categoryId || note.trim() || files.length || spread.on || newTypeName.trim()), () => true);
  const sheetDirty = useFormGuard(sheetMode === "add" || sheetMode === "edit", {
    sheetSpentOn,
    sheetAmount,
    sheetCategoryId,
    sheetPaymentMethodId,
    sheetNote,
    sheetSpread,
    files: sheetFiles.map((file) => file.name + file.size),
    newType: sheetNewTypeName,
  });
  const accounts = balances?.accounts ?? [];
  const multiBank = banksOf(accounts).length > 1;
  const pocketBase = balances ? { accounts, methods: data?.paymentMethods ?? [] } : null;

  useEffect(() => {
    if (!balances) return;
    const banks = banksOf(balances.accounts);
    if (!banks.some((bank) => bank.id === bankId)) setBankId(lastBank(balances.accounts));
    if (!banks.some((bank) => bank.id === sheetBankId)) setSheetBankId(lastBank(balances.accounts));
    const cards = cardsOf(balances.accounts);
    if (!cards.some((card) => card.id === cardId)) setCardId(lastCard(balances.accounts));
    if (!cards.some((card) => card.id === sheetCardId)) setSheetCardId(lastCard(balances.accounts));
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

  function requestCloseSheets() {
    if (sheetMode === "add" || sheetMode === "edit") {
      void closeForm(sheetDirty, closeSheets);
      return;
    }
    closeSheets();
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

  function openReview(entry: Expense) {
    setDetailId(entry.id);
    setDetailPanel("review");
    setDetailError("");
    setEditDirect(false);
    setSheetMode(null);
  }

  function attachFromList(entry: Expense) {
    if (entry.locked) return;
    receiptTarget.current = entry;
    receiptPick.current?.click();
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
    setCategoryId("");
    setPaymentMethodId(defaultPayment);
    setShowAllTypes(false);
    setNote("");
    setFiles([]);
    setNewTypeOpen(false);
    setNewTypeName("");
    setNewPayOpen(false);
    setNewPayName("");
    setDetailsOpen(true);
    setSpread(NO_SPREAD);
    if (!keepDate) setSpentOn(todayISO());
  }

  function clearForm() {
    resetDraft(true);
    setFormError("");
    setSaved("");
  }

  function resetSheetDraft() {
    setSheetSpentOn(spentOn);
    setSheetAmount("");
    setSheetCategoryId("");
    setSheetPaymentMethodId(defaultPayment);
    setSheetBankId(lastBank(accounts));
    setSheetCardId(lastCard(accounts));
    setSheetNote("");
    setSheetFiles([]);
    setSheetShowAllTypes(false);
    setSheetNewTypeOpen(false);
    setSheetNewTypeName("");
    setSheetNewPayOpen(false);
    setSheetNewPayName("");
    setSheetDetailsOpen(true);
    setSheetSpread(NO_SPREAD);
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
    setSheetCardId(cardsOf(accounts).some((card) => card.id === entry.accountId) ? entry.accountId : lastCard(accounts));
    setSheetNote(entry.note);
    setSheetFiles([]);
    setSheetShowAllTypes(false);
    setSheetNewTypeOpen(false);
    setSheetNewTypeName("");
    setSheetNewPayOpen(false);
    setSheetNewPayName("");
    setSheetDetailsOpen(true);
    setSheetSpread(spreadDraftOf(entry));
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
    cardId: string;
    note: string;
    files: File[];
    spentOn: string;
    spread: SpreadDraft;
  }): Promise<{ entry: Expense; receiptNote: string }> {
    if (!options.spentOn) throw new Error("Choose a date.");
    if (!options.categoryId) throw new Error("Choose a type.");
    if (!options.paymentMethodId) throw new Error("Choose a payment method.");
    const paise = amountToPaise(options.amount);
    if (paise == null) throw new Error("Enter an amount.");
    const covers = spreadBody(options.spread, options.spentOn);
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
        accountId: options.paymentMethodId === CARD_METHOD ? options.cardId : options.bankId,
        ...covers,
      }),
    });
    if (options.paymentMethodId === CARD_METHOD) rememberCard(entry.accountId);
    else if (entry.accountId !== CASH_ACCOUNT) rememberBank(entry.accountId);
    const uploaded = await uploadReceipts("expenses", entry.id, options.files);
    const receiptNote = uploaded.error ? ` ${uploaded.error}` : "";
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
        cardId,
        note,
        files,
        spentOn,
        spread,
      });
      setSaved(`Saved ${moneyPlain(entry.amountCents)} · ${entry.categoryName} · ${entry.paymentMethodName || "—"}.${receiptNote}`);
      offerSavedExpense(entry, files.length > 0);
      resetDraft(true);
      setSaveDone(true);
      window.setTimeout(() => setSaveDone(false), 1400);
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
        cardId: sheetCardId,
        note: sheetNote,
        files: sheetFiles,
        spentOn: sheetSpentOn,
        spread: sheetSpread,
      });
      const verb = editingId ? "Updated" : "Saved";
      const moved = entry.spentOn !== spentOn ? ` Saved on ${formatDateLong(entry.spentOn)}.` : "";
      setSaved(`${verb} ${moneyPlain(entry.amountCents)} · ${entry.categoryName} · ${entry.paymentMethodName || "—"}.${moved}${receiptNote}`);
      if (!editingId) offerSavedExpense(entry, sheetFiles.length > 0);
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

  function addFiles(picked: File[]) {
    const result = pickReceipts(picked, files.length);
    setFiles((current) => [...current, ...result.files]);
    setFormError(result.error);
  }

  function addSheetFiles(picked: File[]) {
    const result = pickReceipts(picked, (editingEntry?.receipts.length ?? 0) + sheetFiles.length);
    setSheetFiles((current) => [...current, ...result.files]);
    setSheetError(result.error);
  }

  async function removeReceipt(entry: Expense, receipt: Receipt, setError: (message: string) => void) {
    if (!(await confirmClosedMonth([entry.spentOn], closedMonths))) return;
    if (!(await askConfirm({ title: "Remove receipt", message: `Remove ${receipt.name}? The expense stays.`, confirmLabel: "Remove receipt", danger: true }))) return;
    setError("");
    try {
      await deleteReceipt("expenses", entry.id, receipt);
      await reload({ silent: true });
    } catch (err) {
      setError(errorMessage(err, "Could not remove that receipt."));
    }
  }

  function offerSavedExpense(entry: Expense, hadFiles: boolean) {
    const label = `${moneyPlain(entry.amountCents)} · ${entry.categoryName}`;
    const path = `/api/expenses/${entry.id}/undo`;
    if (hadFiles) {
      offerUndo(path, label);
      return;
    }
    offerUndo(path, label, {
      label: "Add receipt",
      onClick: () => {
        receiptTarget.current = { ...entry, receipts: entry.receipts ?? [], locked: Boolean(entry.locked) };
        receiptPick.current?.click();
      },
    });
  }

  async function attachReceipts(entry: Expense, picked: File[]) {
    if (entry.locked) {
      setDetailError("That expense is locked and cannot be changed.");
      return;
    }
    const result = pickReceipts(picked, entry.receipts.length);
    setDetailError(result.error);
    if (!result.files.length) return;
    if (!(await confirmClosedMonth([entry.spentOn], closedMonths))) return;
    setAttaching(true);
    try {
      const uploaded = await uploadReceipts("expenses", entry.id, result.files);
      if (uploaded.error) setDetailError(uploaded.error);
      setClipNodId(entry.id);
      await reload({ silent: true });
      window.setTimeout(() => setClipNodId((id) => (id === entry.id ? null : id)), 500);
    } finally {
      setAttaching(false);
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

  useEffect(() => {
    if (!data) return;
    if (searchParams.get("new") !== "1") return;
    setSearchParams((params) => {
      params.delete("new");
      return params;
    }, { replace: true });
    openAdd();
    setSheetSpentOn(todayISO());
    // eslint-disable-next-line react-hooks/exhaustive-deps -- open once when asked
  }, [data, searchParams]);

  const sheetTitle = sheetMode === "add" ? "Add expense" : sheetMode === "edit" ? "Edit expense" : detail ? money(detail.amountCents) : "Expense";
  const historyRows = detail
    ? detail.log.length > 0
      ? detail.log
      : [{ action: "created" as const, actorName: "Unknown", detail: "No log was recorded.", at: "" }]
    : [];

  return (
    <div className="site-mode">
      {undoToast}
      <input
        ref={receiptPick}
        type="file"
        accept={RECEIPT_ACCEPT}
        multiple
        hidden
        onChange={(event) => {
          const picked = [...(event.target.files ?? [])];
          event.target.value = "";
          const entry = receiptTarget.current;
          receiptTarget.current = null;
          if (entry && picked.length) void attachReceipts(entry, picked);
        }}
      />
      {error ? <p className="site-alert">{maskAmounts(error)}</p> : null}
      {entries.length > 0 ? (
        <ListFind value={find} onChange={setFind} placeholder="Find type, note, or amount" label="Find expenses" />
      ) : null}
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
        <button type="button" className="site-cal-today site-quick" onClick={() => setQuickDay(spentOn)}>
          Quick add
        </button>
      </div>
      {isToday ? (
        <form
          id="site-expense-form"
          className="site-form receipt-drop"
          onSubmit={(event) => void onSubmit(event)}
          {...receiptDrop((picked) => {
            addFiles(picked);
            setDetailsOpen(true);
          })}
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
            files={files}
            onFiles={addFiles}
            onDropFile={(index) => setFiles((current) => current.filter((_, at) => at !== index))}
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
            pocket={pocketBase ? { ...pocketBase, bankId, cardId } : undefined}
            onBank={setBankId}
            onCard={setCardId}
            spread={spread}
            onSpread={setSpread}
          />
          {formError ? <p className="site-alert">{maskAmounts(formError)}</p> : null}
          {saved ? (
            <p className="site-saved">
              <Icon name="check" /> {maskAmounts(saved)}
            </p>
          ) : null}
          <div className="site-form-actions">
            <button className="site-clear" type="button" aria-label="Clear the form" title="Clear the form" disabled={saving} onClick={clearForm}>
              <Icon name="refresh" />
              Clear
            </button>
            <button
              className={saveDone ? "site-save done" : !saving && categoryId && paymentMethodId && amountToPaise(amount) != null ? "site-save ready" : "site-save"}
              type="submit"
              disabled={saving || !categoryId || !paymentMethodId}
            >
              <Icon name={saveDone ? "check" : "save"} />
              {saveDone ? "Saved" : saving ? "Saving…" : "Save"}
            </button>
          </div>
        </form>
      ) : null}
      {!isToday && formError ? <p className="site-alert">{maskAmounts(formError)}</p> : null}
      {!isToday && saved ? (
        <p className="site-saved">
          <Icon name="check" /> {maskAmounts(saved)}
        </p>
      ) : null}
      <section className={dayGlow ? "site-lines site-card day-glow" : "site-lines site-card"}>
        {dayFlagged.length > 0 ? (
          <button type="button" className="site-review-chip" onClick={openFirstFlagged}>
            <Icon name="flag" />
            {dayFlagged.length === 1 ? "1 needs review" : `${dayFlagged.length} need review`}
          </button>
        ) : null}
        {find.trim() ? (
          <div className="site-lines-head">
            <h2>
              Matches
              {shownLines.length > 0 ? ` · ${shownLines.length}` : ""}
            </h2>
          </div>
        ) : isToday ? (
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
        {find.trim() || !isToday || linesOpen ? (
        <ul>
          {!find.trim() && !desktop ? <li className="site-swipe-hint"><SwipeHint /></li> : null}
          {!find.trim() && !isToday ? (
            <li className="site-total-row">
              <span>Total</span>
              <b data-site-total>
                <CountMoney cents={dayTotal} />
              </b>
            </li>
          ) : null}
          {shownLines.length === 0 ? (
            <li className="site-empty-line">
              <EmptyLeaf>{find.trim() ? "Nothing matches that find." : isToday ? "Nothing yet today." : "Nothing on this date."}</EmptyLeaf>
            </li>
          ) : null}
          {shownLines.map((entry) => {
            const payIcon = paymentIcon(entry.paymentMethodName);
            const thumb = entry.receipts.find(isImageReceipt);
            return (
              <li
                key={entry.id}
                id={`entry-${entry.id}`}
                className={[flashId === entry.id ? "flash slide-in" : "", entry.needsReview ? "flagged" : ""].filter(Boolean).join(" ") || undefined}
              >
                <SwipeRow
                  id={`expense-${entry.id}`}
                  enabled={!desktop}
                  start={[
                    swipeBtn("flag", entry.needsReview ? "Review" : "Flag", "flag", "flag", () => openReview(entry)),
                    entry.receipts.length
                      ? swipeBtn("receipt", "Receipt", "paperclip", "receipt", () => setReceiptViewId(entry.id))
                      : swipeBtn("attach", "Receipt", "paperclip", "attach", () => attachFromList(entry), { disabled: entry.locked }),
                  ]}
                  end={[
                    ...(entry.locked ? [] : [swipeBtn("lock", "Lock", "lock", "lock", () => void lockExpense(entry))]),
                    ...(entry.locked ? [] : [swipeBtn("edit", "Edit", "pencil", "edit", () => beginEdit(entry))]),
                  ]}
                >
                <div className="site-line">
                  <span>
                    <span className="site-line-head">
                      {thumb ? (
                        <button
                          type="button"
                          className="site-line-thumb-btn"
                          aria-label={`View ${entry.receipts.length > 1 ? receiptCountLabel(entry.receipts.length) : "receipt"} for ${entry.categoryName} ${money(entry.amountCents)}`}
                          title={entry.receipts.length > 1 ? `View ${receiptCountLabel(entry.receipts.length)}` : "View receipt"}
                          onClick={() => (setReceiptViewId(entry.id))}
                        >
                          <img className="site-line-thumb" src={receiptUrl("expenses", entry.id, thumb)} alt="" />
                          {entry.receipts.length > 1 ? <small className="receipt-more">+{entry.receipts.length - 1}</small> : null}
                        </button>
                      ) : null}
                      <button
                        type="button"
                        className="site-line-open"
                        onClick={() => openLine(entry)}
                        aria-label={`${entry.categoryName} ${money(entry.amountCents)}`}
                      >
                        <CategoryBadge name={entry.categoryName} />
                        <span className="site-line-name">{entry.categoryName}</span>
                      </button>
                      {payIcon ? (
                        <span className="site-tiny-icon" title={entry.paymentMethodName} aria-label={entry.paymentMethodName}>
                          <Icon name={payIcon} />
                        </span>
                      ) : null}
                      {entry.receipts.length && !thumb && entry.receipts.length > 1 ? (
                        <button
                          type="button"
                          className={clipNodId === entry.id ? "site-tiny-icon receipt-clip clip-nod" : "site-tiny-icon receipt-clip"}
                          title={entry.receipts.map((receipt) => receipt.name).join(", ")}
                          aria-label={`View ${receiptCountLabel(entry.receipts.length)}`}
                          onClick={() => (setReceiptViewId(entry.id))}
                        >
                          <Icon name="paperclip" />
                          <small>{entry.receipts.length}</small>
                        </button>
                      ) : entry.receipts.length ? (
                        <span
                          className={clipNodId === entry.id ? "site-tiny-icon clip-nod" : "site-tiny-icon"}
                          title={entry.receipts.map((receipt) => receipt.name).join(", ")}
                          aria-label={receiptCountLabel(entry.receipts.length)}
                        >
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
                        {[find.trim() ? formatDateShort(entry.spentOn) : "", isSpread(entry) ? spreadTag(entry) : "", entry.note
                          ? !payIcon && entry.paymentMethodName
                            ? `${entry.paymentMethodName} · ${entry.note}`
                            : entry.note
                          : !payIcon && entry.paymentMethodName
                            ? entry.paymentMethodName
                            : isSpread(entry) ? "" : "No note"].filter(Boolean).join(" · ") || "No note"}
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
                </SwipeRow>
              </li>
            );
          })}
        </ul>
        ) : null}
      </section>
      {quickDay && data ? (
        <QuickExpenses
          startDay={quickDay}
          entries={entries}
          categories={[...favoriteTypes, ...categories.filter((category) => !favoriteTypes.includes(category)).sort((a, b) => b.entryCount - a.entryCount)]}
          favoriteCount={favoriteTypes.length}
          paymentMethods={paymentMethods}
          defaultPayment={defaultPayment || (paymentMethods.some((method) => method.id === paymentMethodId) ? paymentMethodId : "")}
          accounts={accounts}
          closedMonths={closedMonths}
          desktop={desktop}
          onClose={() => setQuickDay(null)}
          onSaved={({ day, count, totalCents }) => {
            setQuickDay(null);
            setFormError("");
            setSpentOn(day);
            setCalendarMonth(day.slice(0, 7));
            setLinesOpen(true);
            setSaved(`Saved ${count} ${count === 1 ? "expense" : "expenses"} · ${moneyPlain(totalCents)}.`);
            void reload({ silent: true });
          }}
        />
      ) : null}
      {receiptView ? (
        <ReceiptViewer
          book="expenses"
          entryId={receiptView.id}
          receipts={receiptView.receipts}
          start={Math.max(0, receiptView.receipts.findIndex(isImageReceipt))}
          title={`${receiptView.categoryName} · ${money(receiptView.amountCents)}`}
          onClose={() => setReceiptViewId(null)}
        />
      ) : null}
      <BottomSheet
        open={sheetOpen}
        title={sheetTitle}
        dialog
        onClose={requestCloseSheets}
        autoFocus={sheetMode == null}
      >
        {sheetMode === "add" || sheetMode === "edit" ? (
          <form
            className="site-form site-sheet-form receipt-drop"
            onSubmit={(event) => void onSheetSubmit(event)}
            {...receiptDrop((picked) => {
              addSheetFiles(picked);
              setSheetDetailsOpen(true);
            })}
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
              files={sheetFiles}
              onFiles={addSheetFiles}
              onDropFile={(index) => setSheetFiles((current) => current.filter((_, at) => at !== index))}
              editingEntry={editingEntry}
              onRemoveReceipt={editingEntry ? (receipt) => void removeReceipt(editingEntry, receipt, setSheetError) : undefined}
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
                  ? { ...pocketBase, bankId: sheetBankId, cardId: sheetCardId, previous: editingEntry ? { cents: editingEntry.amountCents, accountId: editingEntry.accountId } : undefined }
                  : undefined
              }
              onBank={setSheetBankId}
              onCard={setSheetCardId}
              spread={sheetSpread}
              onSpread={setSheetSpread}
            />
            {sheetError ? <p className="site-alert">{maskAmounts(sheetError)}</p> : null}
            <SheetActions
              saving={sheetSaving}
              onCancel={() => {
                if (sheetMode === "edit" && !editDirect) {
                  setSheetMode(null);
                  setSheetError("");
                  return;
                }
                requestCloseSheets();
              }}
              actionLabel={sheetMode === "edit" ? "Save changes" : "Add expense"}
              actionIcon={sheetMode === "edit" ? "check" : "plus"}
            />
          </form>
        ) : detail ? (
          <div className="detail-sheet">
            <ReceiptGallery
              book="expenses"
              entryId={detail.id}
              receipts={detail.receipts}
              title={`${detail.categoryName} · ${money(detail.amountCents)}`}
              onRemove={detail.locked ? undefined : (receipt) => void removeReceipt(detail, receipt, setDetailError)}
            />
            {attaching ? <p className="receipt-draft-count" aria-live="polite">Uploading receipts…</p> : null}
            <DetailList
              rows={[
                { label: "Type", value: <CategoryLabel name={detail.categoryName} /> },
                { label: "Payment", value: [detail.paymentMethodName || "—", detail.paymentMethodId === CARD_METHOD || (multiBank && detail.accountId !== CASH_ACCOUNT) ? detail.accountName : ""].filter(Boolean).join(" · ") },
                { label: "Date", value: formatDateLong(detail.spentOn) },
                ...(isSpread(detail)
                  ? [
                      { label: "Covers", value: spreadRange(spreadOfEntry(detail).from, spreadOfEntry(detail).to) },
                      { label: "Left to use", value: money(spreadLeft(detail, todayISO().slice(0, 7))) },
                    ]
                  : []),
                { label: "Note", value: detail.note || "—" },
                { label: "Entered by", value: <PersonName name={detail.enteredByName} /> },
                { label: "Lock", value: detail.locked ? "Locked" : "Open" },
                ...(detail.needsReview ? [{ label: "Review", value: "Needs review" }] : []),
              ]}
            />
            {detailError ? <p className="site-alert">{maskAmounts(detailError)}</p> : null}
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
              {!detail.locked && detail.receipts.length < MAX_RECEIPTS ? (
                <label className="icon-btn" title={detail.receipts.length ? "Add more receipts" : "Attach receipts"}>
                  <Icon name="paperclip" />
                  <ReceiptInput
                    label={detail.receipts.length ? "Add more receipts" : "Attach receipts"}
                    disabled={attaching}
                    onPick={(picked) => void attachReceipts(detail, picked)}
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
                        {row.detail.startsWith("Note:") ? "Note" : row.action === "created" ? "Created" : "Modified"} by <PersonName name={row.actorName} />
                      </span>
                      {row.at ? <time>{formatDateTime(row.at)}</time> : null}
                      {row.detail ? <p>{maskAmounts(row.detail.startsWith("Note:") ? row.detail.slice(5).trim() : row.detail)}</p> : null}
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

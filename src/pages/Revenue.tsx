import { BankPick } from "../bankLogos";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { banksOf, CARD_METHOD, cardsOf, CASH_ACCOUNT, isCashMethod, lastBank, lastCard, rememberBank, rememberCard, type AccountList } from "../accounts";
import { api, errorMessage } from "../api";
import { askConfirm } from "../confirm";
import { confirmClosedMonth, SaveCancelled } from "../closedMonth";
import { ExpenseCalendar } from "../components/ledger/ExpenseCalendar";
import { flyLeaf, flyMoney } from "../components/ledger/moneyFlight";
import { EntryMenu, NoteName } from "../components/ledger/EntryMenu";
import { LockControl } from "../components/ledger/RowActions";
import { ReviewThread } from "../components/ledger/ReviewThread";
import { EmptyLeaf } from "../components/EmptyLeaf";
import { useDesktop } from "../components/desktop/dock";
import { ListFind } from "../components/ListFind";
import { SwipeHint } from "../components/SwipeHint";
import { SwipeRow } from "../components/SwipeRow";
import { Banner, BottomSheet, Button, Icon, IndianDateInput, PageHeader, RupeeInput, SheetActions, useTitle, Skeleton } from "../components/ui";
import { useUndo } from "../components/UndoToast";
import { moneyPlain, formatDateLong, formatDateShort, money, paiseToInput, todayISO } from "../format";
import { matchesFind } from "../listFind";
import { swipeBtn } from "../listSwipe";
import type { NamedOption, Revenue as RevenueEntry } from "../types";
import { useFocusEntry } from "../useFocusEntry";
import { useLoad } from "../useLoad";
import { useStickyBannerOffset } from "../useStickyBanner";

type RevenuePage = { entries: RevenueEntry[]; components: NamedOption[]; paymentMethods: NamedOption[]; closedMonths: string[] };

const NEW_COMPONENT = "__new";

export function Revenue() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { data, error, loading, reload } = useLoad(() => api<RevenuePage>("/api/revenues"));
  const { data: accountList } = useLoad(() => api<AccountList>("/api/accounts"));
  const banks = banksOf(accountList?.accounts ?? []);
  const [bankId, setBankId] = useState("");
  const cards = cardsOf(accountList?.accounts ?? []);
  const [cardId, setCardId] = useState("");
  const [amount, setAmount] = useState("");
  const [receivedOn, setReceivedOn] = useState(todayISO);
  const [note, setNote] = useState("");
  const [componentId, setComponentId] = useState("");
  const [newComponentOpen, setNewComponentOpen] = useState(false);
  const [newComponentName, setNewComponentName] = useState("");
  const [creatingComponent, setCreatingComponent] = useState(false);
  const [paymentMethodId, setPaymentMethodId] = useState("");
  const [editing, setEditing] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [formError, setFormError] = useState("");
  const [saving, setSaving] = useState(false);
  const [reviewOpen, setReviewOpen] = useState<string | null>(null);
  const [calendarMonth, setCalendarMonth] = useState(() => todayISO().slice(0, 7));
  const [selectedDay, setSelectedDay] = useState<string | null>(null);
  const [find, setFind] = useState("");
  const desktop = useDesktop();
  const [savedCue, setSavedCue] = useState(false);
  const { offerUndo, undoToast } = useUndo(reload);
  const [lockPopId, setLockPopId] = useState<string | null>(null);
  const amountRef = useRef<HTMLInputElement>(null);
  const cueTimer = useRef<number | null>(null);
  useTitle("Revenue · My Pocket");

  useEffect(() => {
    if (!data) return;
    if (!data.components.some((component) => component.id === componentId)) {
      setComponentId(data.components[0]?.id ?? "");
    }
    if (!data.paymentMethods.some((method) => method.id === paymentMethodId)) {
      const bank = data.paymentMethods.find((method) => method.name.toLowerCase().includes("bank"));
      setPaymentMethodId(bank?.id ?? data.paymentMethods[0]?.id ?? "");
    }
  }, [data, componentId, paymentMethodId]);

  useEffect(() => {
    if (accountList && !banksOf(accountList.accounts).some((bank) => bank.id === bankId)) setBankId(lastBank(accountList.accounts));
    if (accountList && !cardsOf(accountList.accounts).some((card) => card.id === cardId)) setCardId(lastCard(accountList.accounts));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when the account list changes
  }, [accountList]);

  const pickedMethod = data?.paymentMethods.find((method) => method.id === paymentMethodId);
  const onCard = paymentMethodId === CARD_METHOD;
  const askBank = !onCard && banks.length > 1 && Boolean(pickedMethod) && !isCashMethod(pickedMethod?.name ?? "");

  const entries = data?.entries ?? [];
  const reviewCount = entries.filter((entry) => entry.needsReview).length;
  const closedMonths = data?.closedMonths ?? [];
  const total = entries.reduce((sum, entry) => sum + entry.amountCents, 0);
  const today = todayISO();
  const emptySpend = useMemo(() => new Map<string, { count: number; totalCents: number }>(), []);

  const calendarRevenue = useMemo(() => {
    const map = new Map<string, { count: number; totalCents: number }>();
    for (const entry of entries) {
      if (entry.receivedOn.slice(0, 7) !== calendarMonth) continue;
      const current = map.get(entry.receivedOn) ?? { count: 0, totalCents: 0 };
      current.count += 1;
      current.totalCents += entry.amountCents;
      map.set(entry.receivedOn, current);
    }
    return map;
  }, [entries, calendarMonth]);

  const calendarMonthIn = [...calendarRevenue.values()].reduce((sum, day) => sum + day.totalCents, 0);

  const selectedDayRevenue = useMemo(
    () => (selectedDay ? entries.filter((entry) => entry.receivedOn === selectedDay) : []),
    [entries, selectedDay],
  );
  const foundRevenue = useMemo(
    () =>
      entries
        .filter((entry) =>
          matchesFind(find, [entry.componentName, entry.note, entry.paymentMethodName, entry.accountName, entry.enteredByName, entry.receivedOn, moneyPlain(entry.amountCents)]),
        )
        .sort((a, b) => b.receivedOn.localeCompare(a.receivedOn) || b.createdAt.localeCompare(a.createdAt)),
    [entries, find],
  );
  const shownRevenue = find.trim() ? foundRevenue : selectedDayRevenue;
  const selectedDayIn = selectedDayRevenue.reduce((sum, entry) => sum + entry.amountCents, 0);
  useStickyBannerOffset(Boolean(selectedDay));

  const { flashId, returnTo } = useFocusEntry(Boolean(data), (id) => entries.some((entry) => entry.id === id));

  useEffect(() => {
    if (!flashId || !data) return;
    const target = data.entries.find((entry) => entry.id === flashId);
    if (!target) return;
    setCalendarMonth(target.receivedOn.slice(0, 7));
    setSelectedDay(target.receivedOn);
  }, [flashId, data]);

  function closeDay() {
    if (returnTo) {
      navigate(returnTo);
      return;
    }
    setSelectedDay(null);
    setAdding(false);
    setEditing(null);
    setReviewOpen(null);
  }

  useEffect(
    () => () => {
      if (cueTimer.current) window.clearTimeout(cueTimer.current);
    },
    [],
  );

  function flashSaved() {
    setSavedCue(true);
    if (cueTimer.current) window.clearTimeout(cueTimer.current);
    cueTimer.current = window.setTimeout(() => setSavedCue(false), 1600);
  }

  function resetForm() {
    setEditing(null);
    setAdding(false);
    setAmount("");
    setNote("");
    setReceivedOn(todayISO());
    setNewComponentOpen(false);
    setNewComponentName("");
  }

  async function createComponent() {
    const name = newComponentName.trim();
    if (name.length < 2) {
      setFormError("Enter a component name (at least 2 characters).");
      return;
    }
    setCreatingComponent(true);
    setFormError("");
    try {
      const created = await api<NamedOption>("/api/revenue-components", { method: "POST", body: JSON.stringify({ name }) });
      await reload({ silent: true });
      setComponentId(created.id);
      setNewComponentOpen(false);
      setNewComponentName("");
    } catch (err) {
      setFormError(errorMessage(err, "Could not add that component."));
    } finally {
      setCreatingComponent(false);
    }
  }

  useEffect(() => {
    if (!data || searchParams.get("new") !== "1") return;
    setSearchParams((params) => {
      params.delete("new");
      return params;
    }, { replace: true });
    beginAdd();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- open once when asked
  }, [data, searchParams]);

  function beginAdd(day = selectedDay ?? todayISO()) {
    resetForm();
    setReceivedOn(day);
    setAdding(true);
    setComponentId(data?.components[0]?.id ?? "");
    setCalendarMonth(day.slice(0, 7));
    setSelectedDay(day);
  }

  function openDay(day: string) {
    setSelectedDay(day);
    setCalendarMonth(day.slice(0, 7));
    setEditing(null);
    setReviewOpen(null);
    setAdding(false);
    setFormError("");
  }

  function beginEdit(entry: RevenueEntry) {
    if (entry.locked) {
      setFormError("That revenue is locked and cannot be changed.");
      return;
    }
    setAdding(false);
    setEditing(entry.id);
    setAmount(paiseToInput(entry.amountCents));
    setReceivedOn(entry.receivedOn);
    setNote(entry.note);
    setComponentId(entry.componentId);
    setPaymentMethodId(entry.paymentMethodId ?? "");
    setBankId(banks.some((bank) => bank.id === entry.accountId) ? entry.accountId : lastBank(accountList?.accounts ?? []));
    setCardId(cards.some((card) => card.id === entry.accountId) ? entry.accountId : lastCard(accountList?.accounts ?? []));
    setFormError("");
  }

  async function lockRevenue(entry: RevenueEntry) {
    if (entry.locked) return;
    if (!(await askConfirm({ title: "Lock income", message: "Lock this income entry? It cannot be changed after that.", confirmLabel: "Lock income", danger: true }))) return;
    setFormError("");
    try {
      if (editing === entry.id) resetForm();
      await api(`/api/revenues/${entry.id}/lock`, { method: "POST", body: "{}" });
      setLockPopId(entry.id);
      await reload();
      window.setTimeout(() => setLockPopId((id) => (id === entry.id ? null : id)), 720);
    } catch (err) {
      setFormError(errorMessage(err, "Could not lock that revenue."));
    }
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    const editingId = editing;
    if (editingId) {
      const previous = entries.find((entry) => entry.id === editingId);
      if (!(await confirmClosedMonth([receivedOn, previous?.receivedOn ?? ""], closedMonths))) return;
    }
    setFormError("");
    setSaving(true);
    try {
      const saved = await api<RevenueEntry>(editingId ? `/api/revenues/${editingId}` : "/api/revenues", {
        method: editingId ? "PATCH" : "POST",
        body: JSON.stringify({ amount, receivedOn, note, componentId, paymentMethodId, accountId: onCard ? cardId : bankId }),
      });
      if (onCard) rememberCard(saved.accountId);
      else if (saved.accountId !== CASH_ACCOUNT) rememberBank(saved.accountId);
      const launch = editingId ? null : amountRef.current?.getBoundingClientRect() ?? null;
      if (editingId) {
        resetForm();
      } else {
        setAmount("");
        setNote("");
        setAdding(true);
        setEditing(null);
        setSelectedDay(receivedOn);
        setCalendarMonth(receivedOn.slice(0, 7));
        flashSaved();
        offerUndo(`/api/revenues/${saved.id}/undo`, `${moneyPlain(saved.amountCents)} · ${saved.componentName}`);
      }
      await reload();
      if (!editingId) {
        amountRef.current?.focus({ preventScroll: true });
        if (launch) {
          flyMoney(launch, saved.amountCents, [`[data-day-total="${saved.receivedOn}"]`, `[data-month-total="${saved.receivedOn.slice(0, 7)}"]`]);
          flyLeaf(launch, saved.receivedOn, "in");
        }
      }
    } catch (err) {
      setFormError(errorMessage(err, "Could not save that revenue."));
    } finally {
      setSaving(false);
    }
  }

  async function addReviewNote(entry: RevenueEntry, note: string) {
    if (!(await confirmClosedMonth([entry.receivedOn], closedMonths))) throw new SaveCancelled();
    await api(`/api/revenues/${entry.id}/review-notes`, { method: "POST", body: JSON.stringify({ note }) });
    await reload();
  }

  async function clearReview(entry: RevenueEntry, note: string) {
    if (!(await confirmClosedMonth([entry.receivedOn], closedMonths))) throw new SaveCancelled();
    await api(`/api/revenues/${entry.id}/review`, {
      method: "PATCH",
      body: JSON.stringify({ needsReview: false, note }),
    });
    await reload();
  }

  const editor = (
    <form className="expense-editor" onSubmit={(event) => void onSubmit(event)}>
      {savedCue ? (
        <p className="saved-cue" aria-live="polite">
          <Icon name="check" /> Saved · next line
        </p>
      ) : null}
      <div className="expense-editor-main">
        <label className="exp-field exp-date">
          <span>Date</span>
          <IndianDateInput required label="Date" value={receivedOn} onChange={setReceivedOn} />
        </label>
        <label className="exp-field exp-amount">
          <span>Amount</span>
          <RupeeInput ref={amountRef} required value={amount} onChange={setAmount} />
        </label>
        {newComponentOpen || data?.components.length === 0 ? (
          <div className="exp-field exp-category exp-new-component">
            <span>New component</span>
            <div className="exp-new-component-row">
              <input
                autoFocus
                aria-label="New component name"
                placeholder="e.g. Bonus"
                maxLength={40}
                value={newComponentName}
                disabled={creatingComponent}
                onChange={(event) => setNewComponentName(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.preventDefault();
                    void createComponent();
                  }
                }}
              />
              <Button size="small" tone="primary" disabled={creatingComponent} onClick={() => void createComponent()}>
                {creatingComponent ? "…" : "Add"}
              </Button>
              {data?.components.length ? (
                <button
                  type="button"
                  className="icon-btn"
                  aria-label="Cancel new component"
                  title="Cancel"
                  onClick={() => {
                    setNewComponentOpen(false);
                    setNewComponentName("");
                  }}
                >
                  <Icon name="x" />
                </button>
              ) : null}
            </div>
          </div>
        ) : (
          <label className="exp-field exp-category">
            <span>Component</span>
            <select
              required
              aria-label="Component"
              value={componentId}
              onChange={(event) => {
                if (event.target.value === NEW_COMPONENT) setNewComponentOpen(true);
                else setComponentId(event.target.value);
              }}
            >
              {data?.components.map((component) => (
                <option key={component.id} value={component.id}>
                  {component.name}
                </option>
              ))}
              <option value={NEW_COMPONENT}>＋ New component…</option>
            </select>
          </label>
        )}
        <label className="exp-field exp-category">
          <span>Received as</span>
          <select required aria-label="Received as" value={paymentMethodId} onChange={(event) => setPaymentMethodId(event.target.value)}>
            {(data?.paymentMethods ?? []).map((method) => (
              <option key={method.id} value={method.id}>
                {method.name}
              </option>
            ))}
          </select>
        </label>
        {onCard && cards.length > 1 ? (
          <label className="exp-field exp-category">
            <span>Onto card</span>
            <select required aria-label="Onto card" value={cardId} onChange={(event) => setCardId(event.target.value)}>
              {cards.map((card) => (
                <option key={card.id} value={card.id}>
                  {card.name}
                </option>
              ))}
            </select>
          </label>
        ) : null}
        {askBank ? (
          <label className="exp-field exp-category">
            <span>Into bank</span>
            <BankPick name={banks.find((bank) => bank.id === bankId)?.name}>
              <select required aria-label="Into bank" value={bankId} onChange={(event) => setBankId(event.target.value)}>
                {banks.map((bank) => (
                  <option key={bank.id} value={bank.id}>
                    {bank.name}
                  </option>
                ))}
              </select>
            </BankPick>
          </label>
        ) : null}
        <label className="exp-field exp-note">
          <span>Note</span>
          <input aria-label="Note" placeholder="Optional" maxLength={400} value={note} onChange={(event) => setNote(event.target.value)} />
        </label>
        <div className="expense-editor-foot">
          <SheetActions
            saving={saving}
            onCancel={resetForm}
            actionLabel={editing ? "Save changes" : "Add revenue"}
            actionIcon={editing ? "check" : "plus"}
          />
        </div>
      </div>
    </form>
  );

  const sheetOpen = adding || Boolean(editing);

  return (
    <div className="page">
      {undoToast}
      <PageHeader
        title="Revenue"
        lede={loading ? "Loading…" : `${entries.length} ${entries.length === 1 ? "entry" : "entries"} · ${money(total)}${reviewCount ? ` · ${reviewCount} to review` : ""}`}
        action={
          <div className="form-actions">
            <Link className="btn ghost" to="/books/revenue-components">
              <Icon name="tag" /> Components
            </Link>
            <Button tone="primary" className="btn-icon" onClick={() => beginAdd()} disabled={adding} aria-label="Add revenue" title="Add revenue">
              <Icon name="plus" />
            </Button>
          </div>
        }
      />
      {error ? <Banner tone="error">{error}</Banner> : null}
      {formError ? <Banner tone="error">{formError}</Banner> : null}
      {loading ? <Skeleton label="Loading revenue…" /> : null}
      {entries.length > 0 ? <ListFind value={find} onChange={setFind} placeholder="Find type, note, or amount" label="Find income" /> : null}
      <ExpenseCalendar
        mode="in"
        month={calendarMonth}
        today={today}
        selectedDay={selectedDay}
        spendByDay={emptySpend}
        revenueByDay={calendarRevenue}
        monthOutCents={0}
        monthInCents={calendarMonthIn}
        onMonthChange={(month) => {
          setCalendarMonth(month);
          setSelectedDay(null);
          setAdding(false);
          setEditing(null);
        }}
        onSelectDay={openDay}
      />
      {find.trim() || selectedDay ? (
        <section className="day-panel" aria-label={find.trim() ? "Income matches" : `Revenue on ${formatDateLong(selectedDay ?? today)}`}>
          <header className="day-panel-head">
            <div className="day-panel-head-main">
              {find.trim() ? null : (
              <button
                className="icon-btn day-back"
                type="button"
                aria-label={returnTo ? "Back to today’s transactions" : "Back to calendar"}
                title="Back"
                onClick={closeDay}
              >
                <Icon name="back" />
              </button>
              )}
              <strong>{find.trim() ? "Matches" : formatDateLong(selectedDay ?? today)}</strong>
              <div className="day-report-stats">
                <span className="cal-stat in">
                  <em>In</em>
                  <b data-day-total={selectedDay ?? "find"}>{money(find.trim() ? shownRevenue.reduce((sum, entry) => sum + entry.amountCents, 0) : selectedDayIn)}</b>
                </span>
              </div>
            </div>
          </header>
          <ul className="day-panel-list">
            {!desktop ? <li className="site-swipe-hint"><SwipeHint /></li> : null}
            {shownRevenue.length === 0 ? (
              <li className="day-empty">
                <EmptyLeaf>{find.trim() ? "Nothing matches that find." : "No revenue this day."}</EmptyLeaf>
              </li>
            ) : null}
            {shownRevenue.map((entry) => (
                <li
                  key={entry.id}
                  id={`entry-${entry.id}`}
                  className={[entry.needsReview ? "needs-review" : "", entry.locked ? "locked" : "", lockPopId === entry.id ? "lock-in" : "", flashId === entry.id ? "focus-flash" : "", editing === entry.id ? "editing" : ""].filter(Boolean).join(" ") || undefined}
                >
                  <SwipeRow
                    id={`revenue-${entry.id}`}
                    enabled={!desktop}
                    start={[swipeBtn("flag", entry.needsReview ? "Review" : "Flag", "flag", "flag", () => setReviewOpen(entry.id))]}
                    end={[
                      ...(entry.locked ? [] : [swipeBtn("lock", "Lock", "lock", "lock", () => void lockRevenue(entry))]),
                      ...(entry.locked ? [] : [swipeBtn("edit", "Edit", "pencil", "edit", () => beginEdit(entry))]),
                    ]}
                  >
                  <div className="day-item">
                    <NoteName
                      name={entry.componentName}
                      note={[find.trim() ? formatDateShort(entry.receivedOn) : "", [entry.paymentMethodName, entry.paymentMethodId === CARD_METHOD || (banks.length > 1 && entry.accountId !== CASH_ACCOUNT) ? entry.accountName : ""].filter(Boolean).join(" · "), entry.note].filter(Boolean).join("\n")}
                    />
                    <strong className="amount-in">{money(entry.amountCents)}</strong>
                    <span className="day-tools">
                      <LockControl locked={entry.locked} pop={lockPopId === entry.id} onLock={entry.locked ? undefined : () => void lockRevenue(entry)} />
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
                  </SwipeRow>
                </li>
            ))}
          </ul>
        </section>
      ) : null}

      <BottomSheet
        open={sheetOpen}
        title={editing ? "Edit revenue" : "New revenue"}
        onClose={resetForm}
      >
        {formError ? <Banner tone="error">{formError}</Banner> : null}
        {editor}
      </BottomSheet>
    </div>
  );
}

import { useMemo, useRef, useState, type CSSProperties, type FormEvent, type KeyboardEvent } from "react";
import { banksOf, CARD_METHOD, cardsOf, isCashMethod, lastBank, lastCard, type Account } from "../../accounts";
import { api, errorMessage } from "../../api";
import { confirmClosedMonth } from "../../closedMonth";
import { askConfirm } from "../../confirm";
import { askDiscard, useUnsaved } from "../../unsaved";
import { caretFromMoneyIndex, formatIndianMoneyInput, maskAmounts, money, moneyCaretIndex, sanitizeMoneyInput } from "../../format";
import { paymentIcon } from "../../paymentIcon";
import type { Expense, NamedOption } from "../../types";
import { CategoryBadge } from "../NamedLabel";
import { BottomSheet, Button, Icon, IndianDateInput } from "../ui";
import "../../quickAdd.css";

type Line = { key: number; categoryId: string; paymentMethodId: string; accountId: string; note: string; amount: string };

const MAX_LINES = 50;
const TOP_TYPES = 4;

function paiseOf(value: string): number {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? Math.round(n * 100) : 0;
}

const isUsed = (line: Line) => Boolean(line.categoryId || line.note.trim() || line.amount);

function shortName(name: string) {
  const key = name.trim().toLowerCase();
  if (key === "bank transfer" || key === "bank") return "Bank";
  if (key === "credit card") return "Card";
  return name;
}

function accountFor(method: NamedOption | undefined, accounts: Account[], bankId: string, cardId: string): string {
  if (!method) return "";
  if (method.id === CARD_METHOD) return cardId;
  if (isCashMethod(method.name)) return accounts.find((account) => account.kind === "cash")?.id ?? "";
  return bankId;
}

export function QuickExpenses({
  startDay,
  entries,
  categories,
  favoriteCount = 0,
  paymentMethods,
  defaultPayment,
  accounts,
  closedMonths,
  desktop,
  onClose,
  onSaved,
}: {
  startDay: string;
  entries: Expense[];
  categories: NamedOption[];
  favoriteCount?: number;
  paymentMethods: NamedOption[];
  defaultPayment: string;
  accounts: Account[];
  closedMonths: string[];
  desktop: boolean;
  onClose: () => void;
  onSaved: (result: { day: string; count: number; totalCents: number }) => void;
}) {
  const firstPayment = defaultPayment || paymentMethods[0]?.id || "";
  const nextKey = useRef(1);
  const [day, setDay] = useState(startDay);
  const [allPayment, setAllPayment] = useState(firstPayment);
  const [bankId, setBankId] = useState(() => lastBank(accounts));
  const [cardId, setCardId] = useState(() => lastCard(accounts));
  const blank = (paymentMethodId: string): Line => ({
    key: nextKey.current++,
    categoryId: "",
    paymentMethodId,
    accountId: accountFor(paymentMethods.find((method) => method.id === paymentMethodId), accounts, bankId, cardId),
    note: "",
    amount: "",
  });
  const [lines, setLines] = useState<Line[]>(() => [blank(firstPayment)]);
  const [picking, setPickingState] = useState<number | null>(0);
  const [allTypes, setAllTypes] = useState(false);
  const setPicking = (key: number | null) => {
    setPickingState(key);
    setAllTypes(false);
  };
  const topCount = Math.max(TOP_TYPES, favoriteCount);
  const topTypes = categories.length <= topCount + 1 ? categories : categories.slice(0, topCount);
  const hiddenTypes = categories.length - topTypes.length;
  const [checked, setChecked] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const gridRef = useRef<HTMLDivElement>(null);

  const pays = useMemo(() => paymentMethods.map((method) => ({ id: method.id, name: shortName(method.name), icon: paymentIcon(method.name) })), [paymentMethods]);
  const payWidth = Math.max(110, pays.reduce((sum, pay) => sum + (pay.icon ? 36 : Math.min(110, 20 + pay.name.length * 8)), 14));
  const nameOf = (id: string) => categories.find((category) => category.id === id)?.name ?? "";
  const methodOf = (id: string) => paymentMethods.find((method) => method.id === id);

  const used = lines.filter(isUsed);
  useUnsaved(used.length > 0, () => true);
  const total = used.reduce((sum, line) => sum + paiseOf(line.amount), 0);
  const needsBank = used.some((line) => {
    const method = methodOf(line.paymentMethodId);
    return Boolean(method) && method!.id !== CARD_METHOD && !isCashMethod(method!.name);
  });
  const needsCard = used.some((line) => line.paymentMethodId === CARD_METHOD);

  function focusIn(key: number, selector: string) {
    requestAnimationFrame(() => gridRef.current?.querySelector<HTMLElement>(`[data-line="${key}"] ${selector}`)?.focus());
  }

  function update(key: number, patch: Partial<Line>) {
    setError("");
    const next = lines.map((line) => (line.key === key ? { ...line, ...patch } : line));
    const last = next[next.length - 1];
    if (isUsed(last) && next.length < MAX_LINES) next.push(blank(allPayment));
    setLines(next);
  }

  function remove(key: number) {
    const next = lines.filter((line) => line.key !== key);
    if (!next.length || isUsed(next[next.length - 1])) next.push(blank(allPayment));
    setLines(next);
    if (picking === key) setPicking(null);
  }

  function chooseType(key: number, categoryId: string) {
    update(key, { categoryId });
    setPicking(null);
    focusIn(key, ".qa-amount");
  }

  function onEnter(event: KeyboardEvent<HTMLInputElement>, index: number) {
    if (event.key !== "Enter") return;
    event.preventDefault();
    const next = lines[index + 1];
    if (!next) return;
    if (!next.categoryId) setPicking(next.key);
    focusIn(next.key, next.categoryId ? ".qa-amount" : ".qa-type");
  }

  async function close() {
    if (saving) return;
    if (used.length && !(await askDiscard())) return;
    onClose();
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    if (saving || !used.length) return;
    setChecked(true);
    const missing = used.find((line) => !line.categoryId || !paiseOf(line.amount) || !line.paymentMethodId);
    if (missing) {
      setError("Each line needs a type, a payment method, and an amount.");
      if (!missing.categoryId) setPicking(missing.key);
      focusIn(missing.key, missing.categoryId ? ".qa-amount" : ".qa-type");
      return;
    }
    if (!day) {
      setError("Choose a date.");
      return;
    }
    const repeats = used.filter((line) =>
      entries.some((entry) => entry.spentOn === day && entry.categoryId === line.categoryId && entry.amountCents === paiseOf(line.amount)),
    ).length;
    if (repeats && !(await askConfirm({
      title: "Possible duplicate",
      message: `${repeats === 1 ? "1 line matches an expense" : `${repeats} lines match expenses`} already saved for this day.`,
      confirmLabel: "Add anyway",
    }))) return;
    if (!(await confirmClosedMonth([day], closedMonths))) return;
    setSaving(true);
    setError("");
    try {
      const result = await api<{ ids: string[]; totalCents: number }>("/api/expenses/bulk", {
        method: "POST",
        body: JSON.stringify({
          spentOn: day,
          lines: used.map((line) => ({
            categoryId: line.categoryId,
            paymentMethodId: line.paymentMethodId,
            accountId: accountFor(methodOf(line.paymentMethodId), accounts, bankId, cardId) || line.accountId,
            note: line.note,
            amount: line.amount,
          })),
        }),
      });
      onSaved({ day, count: result.ids.length, totalCents: result.totalCents });
    } catch (err) {
      setError(errorMessage(err, "Could not save these expenses."));
      setSaving(false);
    }
  }

  return (
    <BottomSheet open title="Quick add expenses" onClose={() => void close()} dialog wide autoFocus={false} className="qa-root">
      <form className={desktop ? "qa qa-desk" : "qa qa-phone"} onSubmit={(event) => void save(event)}>
        <div className="qa-top">
          <label className="qa-field">
            <span>Day</span>
            <IndianDateInput required label="Day" value={day} onChange={setDay} />
          </label>
          <div className="qa-field">
            <span>All paid with</span>
            <div className="pay-picks named" role="group" aria-label="Payment method for all lines">
              {pays.map((pay) => (
                <button
                  key={pay.id}
                  type="button"
                  aria-pressed={allPayment === pay.id}
                  onClick={() => {
                    setAllPayment(pay.id);
                    setLines((list) => list.map((line) => ({ ...line, paymentMethodId: pay.id })));
                  }}
                >
                  {pay.icon ? <Icon name={pay.icon} /> : null}
                  {pay.name}
                </button>
              ))}
            </div>
          </div>
          {needsBank && banksOf(accounts).length > 1 ? (
            <label className="qa-field">
              <span>Bank</span>
              <select value={bankId} onChange={(event) => setBankId(event.target.value)}>
                {banksOf(accounts).map((bank) => (
                  <option key={bank.id} value={bank.id}>{bank.name}</option>
                ))}
              </select>
            </label>
          ) : null}
          {needsCard && cardsOf(accounts).length > 1 ? (
            <label className="qa-field">
              <span>Card</span>
              <select value={cardId} onChange={(event) => setCardId(event.target.value)}>
                {cardsOf(accounts).map((card) => (
                  <option key={card.id} value={card.id}>{card.name}</option>
                ))}
              </select>
            </label>
          ) : null}
        </div>

        <div className="qa-grid" ref={gridRef} style={{ "--qa-pay": `${payWidth}px` } as CSSProperties}>
          {desktop ? (
            <div className="qa-row qa-head" aria-hidden="true">
              <span />
              <span>Type</span>
              <span>Paid with</span>
              <span>Note</span>
              <span className="qa-num">Amount ₹</span>
              <span />
            </div>
          ) : null}
          {lines.map((line, index) => {
            const n = index + 1;
            const filled = isUsed(line);
            const type = nameOf(line.categoryId);
            const cents = paiseOf(line.amount);
            const repeat = cents ? entries.find((entry) => entry.spentOn === day && entry.categoryId === line.categoryId && entry.amountCents === cents) : null;
            const open = picking === line.key;
            const extraType = type ? categories.find((category) => category.id === line.categoryId && !topTypes.includes(category)) : undefined;
            const shownTypes = allTypes ? categories : extraType ? [...topTypes, extraType] : topTypes;
            return (
              <div key={line.key} className="qa-row" data-line={line.key} role="group" aria-label={`Line ${n}`}>
                <span className="qa-no">{n}</span>
                <button
                  type="button"
                  className={`qa-type${type ? "" : " empty"}${checked && filled && !type ? " bad" : ""}`}
                  aria-expanded={open}
                  aria-label={`Type for line ${n}: ${type || "not chosen"}`}
                  onClick={() => setPicking(open ? null : line.key)}
                >
                  {type ? <CategoryBadge name={type} /> : <span className="qa-plus"><Icon name="plus" /></span>}
                  <span className="qa-type-name">{type || "Choose type"}</span>
                </button>
                <div className="qa-pay">
                  <div className="pay-picks" role="group" aria-label={`Paid with for line ${n}`}>
                    {pays.map((pay) => (
                      <button key={pay.id} type="button" aria-pressed={line.paymentMethodId === pay.id} title={pay.name} onClick={() => update(line.key, { paymentMethodId: pay.id })}>
                        {pay.icon ? <Icon name={pay.icon} /> : pay.name}
                      </button>
                    ))}
                  </div>
                </div>
                <input
                  className="qa-note"
                  aria-label={`Note for line ${n}`}
                  placeholder="Note"
                  maxLength={400}
                  value={line.note}
                  onChange={(event) => update(line.key, { note: event.target.value })}
                  onKeyDown={(event) => onEnter(event, index)}
                />
                <input
                  className={`qa-amount${checked && filled && !cents ? " bad" : ""}`}
                  inputMode="decimal"
                  enterKeyHint="next"
                  aria-label={`Amount for line ${n}`}
                  placeholder="₹ 0"
                  value={formatIndianMoneyInput(line.amount)}
                  onChange={(event) => {
                    const input = event.target;
                    const caret = moneyCaretIndex(input.value, input.selectionStart);
                    const amount = sanitizeMoneyInput(input.value);
                    update(line.key, { amount });
                    requestAnimationFrame(() => {
                      const pos = caretFromMoneyIndex(formatIndianMoneyInput(amount), caret);
                      input.setSelectionRange(pos, pos);
                    });
                  }}
                  onKeyDown={(event) => onEnter(event, index)}
                />
                <button type="button" className="qa-remove" aria-label={`Remove line ${n}`} title="Remove line" disabled={!filled && lines.length === 1} onClick={() => remove(line.key)}>
                  <Icon name="x" />
                </button>
                {repeat ? <p className="qa-repeat">A {repeat.categoryName} expense of {money(repeat.amountCents)} is already saved for this day.</p> : null}
                {open ? (
                  <div className="qa-types" role="group" aria-label={`Choose a type for line ${n}`}>
                    {shownTypes.map((category) => (
                      <button key={category.id} type="button" aria-pressed={category.id === line.categoryId} onClick={() => chooseType(line.key, category.id)}>
                        <CategoryBadge name={category.name} />
                        <span>{category.name}</span>
                      </button>
                    ))}
                    {hiddenTypes > 0 ? (
                      <button type="button" className="qa-more" aria-expanded={allTypes} onClick={() => setAllTypes((value) => !value)}>
                        {allTypes ? "Show less" : `+${categories.length - shownTypes.length} more`}
                      </button>
                    ) : null}
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>

        <div className="qa-notes" aria-live="polite">
          {desktop ? <p>Tab moves across a line and Enter goes to the next one.</p> : null}
        </div>
        <div className="qa-foot">
          {error ? <p className="qa-error" role="alert">{maskAmounts(error)}</p> : null}
          <div className="qa-total">
            <span>{used.length} {used.length === 1 ? "line" : "lines"}</span>
            <strong>{money(total)}</strong>
          </div>
          <Button onClick={() => void close()} disabled={saving}>Cancel</Button>
          <Button type="submit" tone="primary" disabled={saving || !used.length}>
            {saving ? "Saving…" : used.length ? `Save all ${used.length}` : "Save all"}
          </Button>
        </div>
      </form>
    </BottomSheet>
  );
}

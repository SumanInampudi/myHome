import { useState, type FormEvent } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { BankLogo } from "../bankLogos";
import { accountName, AccountSelect, banksOf, cardsOf, CASH_ACCOUNT, lastBank, MAIN_BANK, owedOn, type Account } from "../accounts";
import { CreditCards } from "../components/CreditCards";
import { api, errorMessage } from "../api";
import { askConfirm } from "../confirm";
import { flyBetween } from "../components/ledger/moneyFlight";
import { ListFind } from "../components/ListFind";
import { DetailList, PeekList, PeekRow } from "../components/PeekList";
import { Banner, Boot, BottomSheet, Button, Field, Icon, IndianDateInput, PageHeader, RupeeInput, SheetActions, useTitle } from "../components/ui";
import { entryHref } from "../entryLinks";
import { formatDateShort, money, moneyPlain, paiseToInput, todayISO } from "../format";
import { matchesFind } from "../listFind";
import { swipeBtn } from "../listSwipe";
import { useLoad } from "../useLoad";

type Movement = {
  id: string;
  movedOn: string;
  fromAccount: string;
  toAccount: string;
  amountCents: number;
  note: string;
  locked: boolean;
};

type CashActivity = {
  id: string;
  kind: "move" | "expense" | "revenue" | "borrowed" | "repaid" | "received" | "lent" | "invested" | "redeemed";
  on: string;
  amountCents: number;
  inflow: boolean;
  title: string;
  note: string;
  locked: boolean;
};

type CashPage = {
  today: string;
  opening: { openingOn: string; bankCents: number; cashCents: number } | null;
  accounts: Account[];
  account: string;
  cashCents: number;
  bankCents: number;
  entries: Movement[];
  activity: CashActivity[];
};

type AccountDraft = { key: string; id?: string; name: string; opening: string; kind: Account["kind"]; fixed: boolean };

function activityHref(row: CashActivity): string | null {
  if (row.kind === "expense") return entryHref("expense", row.id);
  if (row.kind === "revenue") return entryHref("revenue", row.id);
  if (row.kind === "borrowed" || row.kind === "repaid") return "/books/payables";
  if (row.kind === "received" || row.kind === "lent") return "/books/receivables";
  if (row.kind === "invested" || row.kind === "redeemed") return "/books/investments";
  return null;
}

function activityLabel(row: CashActivity): string {
  if (row.kind === "expense") return "Expense";
  if (row.kind === "revenue") return "Income";
  if (row.kind === "borrowed") return "Borrowed";
  if (row.kind === "repaid") return "Loan repayment";
  if (row.kind === "received") return "Repayment received";
  if (row.kind === "lent") return "Money lent";
  if (row.kind === "invested") return "Investment";
  if (row.kind === "redeemed") return "Investment sold";
  return "Transfer";
}

function CardPayHint({ card, onPick }: { card: Account; onPick: (cents: number) => void }) {
  const owed = owedOn(card);
  const cycle = card.card?.cycle;
  const statement = cycle?.statementOn ? cycle.dueCents : 0;
  if (owed <= 0) return <p className="quiet credit-hint">Nothing is owed on {card.name}.</p>;
  return (
    <div className="credit-pay-hint">
      {statement > 0 && statement !== owed ? (
        <Button size="small" onClick={() => onPick(statement)}>
          Statement {money(statement)}
        </Button>
      ) : null}
      <Button size="small" onClick={() => onPick(owed)}>
        Full balance {money(owed)}
      </Button>
    </div>
  );
}

export function Cash() {
  const [params, setParams] = useSearchParams();
  const requested = params.get("account") ?? "";
  const { data, error, loading, reload } = useLoad(
    () => api<CashPage>(requested ? `/api/cash?account=${encodeURIComponent(requested)}` : "/api/cash"),
    requested,
  );
  const [sheet, setSheet] = useState<"move" | "accounts" | null>(null);
  const [editing, setEditing] = useState<Movement | null>(null);
  const [fromAccount, setFromAccount] = useState(MAIN_BANK);
  const [toAccount, setToAccount] = useState(CASH_ACCOUNT);
  const [movedOn, setMovedOn] = useState(todayISO);
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [openingOn, setOpeningOn] = useState(todayISO);
  const [drafts, setDrafts] = useState<AccountDraft[]>([]);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState("");
  const [detailKey, setDetailKey] = useState<string | null>(null);
  const [find, setFind] = useState("");
  useTitle("Cash & bank · My Pocket");

  const accounts = data?.accounts ?? [];
  const selected = accounts.find((account) => account.id === data?.account) ?? null;
  const held = accounts.filter((account) => account.kind !== "card");
  const cards = cardsOf(accounts);
  const totalCents = held.reduce((sum, account) => sum + account.balanceCents, 0);
  const onCard = selected?.kind === "card";
  const payingCard = cards.some((card) => card.id === toAccount);
  const advancing = !payingCard && cards.some((card) => card.id === fromAccount);
  const activity = data?.activity ?? [];
  const shownActivity = activity.filter((row) => matchesFind(find, [row.title, row.note, row.on, activityLabel(row), moneyPlain(row.amountCents)]));
  const detail = activity.find((row) => `${row.kind}-${row.id}` === detailKey) ?? null;
  const detailMove = detail?.kind === "move" ? (data?.entries.find((entry) => entry.id === detail.id) ?? null) : null;

  function selectAccount(id: string) {
    setDetailKey(null);
    setParams(
      (current) => {
        const next = new URLSearchParams(current);
        next.set("account", id);
        return next;
      },
      { replace: true },
    );
  }

  function payCard(card: Account) {
    beginMove();
    setFromAccount(lastBank(accounts));
    setToAccount(card.id);
    const due = card.card?.cycle?.statementOn && card.card.cycle.dueCents > 0 ? card.card.cycle.dueCents : owedOn(card);
    setAmount(due > 0 ? paiseToInput(due) : "");
  }

  function cashAdvance(card: Account) {
    beginMove();
    setFromAccount(card.id);
    setToAccount(CASH_ACCOUNT);
  }

  function beginMove(entry?: Movement) {
    const current = data?.account ?? CASH_ACCOUNT;
    const firstBank = banksOf(accounts)[0]?.id ?? MAIN_BANK;
    setEditing(entry ?? null);
    setFromAccount(entry?.fromAccount ?? (current === CASH_ACCOUNT ? firstBank : current));
    setToAccount(entry?.toAccount ?? CASH_ACCOUNT);
    setMovedOn(entry?.movedOn ?? todayISO());
    setAmount(entry ? paiseToInput(entry.amountCents) : "");
    setNote(entry?.note ?? "");
    setFormError("");
    setSheet("move");
  }

  function beginAccounts() {
    setOpeningOn(data?.opening?.openingOn ?? todayISO());
    setDrafts(
      held.map((account) => ({
        key: account.id,
        id: account.id,
        name: account.name,
        opening: account.openingCents ? paiseToInput(account.openingCents) : "",
        kind: account.kind,
        fixed: account.id === CASH_ACCOUNT || account.id === MAIN_BANK,
      })),
    );
    setFormError("");
    setSheet("accounts");
  }

  function changeDraft(key: string, patch: Partial<AccountDraft>) {
    setDrafts((list) => list.map((draft) => (draft.key === key ? { ...draft, ...patch } : draft)));
  }

  async function removeDraft(draft: AccountDraft) {
    const saved = draft.id ? accounts.find((account) => account.id === draft.id) : null;
    if (saved) {
      if (saved.balanceCents !== 0) {
        setFormError(`${saved.name} still has ${money(saved.balanceCents)}. Move it to another account first, then remove ${saved.name}.`);
        return;
      }
      const ok = await askConfirm({
        title: "Remove bank account",
        message: `Remove ${saved.name}? Its balance is ₹0. This happens when you save.`,
        confirmLabel: "Remove",
        danger: true,
      });
      if (!ok) return;
    }
    setFormError("");
    setDrafts((list) => list.filter((item) => item.key !== draft.key));
  }

  async function saveMove(event: FormEvent) {
    event.preventDefault();
    if (fromAccount === toAccount) {
      setFormError("Choose two different accounts.");
      return;
    }
    setSaving(true);
    setFormError("");
    try {
      await api(editing ? `/api/cash/movements/${editing.id}` : "/api/cash/movements", {
        method: editing ? "PATCH" : "POST",
        body: JSON.stringify({ fromAccount, toAccount, movedOn, amount, note }),
      });
      setSheet(null);
      if (editing) {
        await reload();
      } else {
        await reload({ silent: true });
        flyBetween(`[data-account="${CSS.escape(fromAccount)}"]`, `[data-account="${CSS.escape(toAccount)}"]`, Math.round(Number(amount) * 100));
      }
    } catch (err) {
      setFormError(errorMessage(err, "Could not save that transfer."));
    } finally {
      setSaving(false);
    }
  }

  async function saveAccounts(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setFormError("");
    try {
      await api("/api/accounts", {
        method: "PUT",
        body: JSON.stringify({ openingOn, accounts: drafts.map((draft) => ({ id: draft.id, name: draft.name, opening: draft.opening })) }),
      });
      setSheet(null);
      await reload();
    } catch (err) {
      setFormError(errorMessage(err, "Could not save the accounts."));
    } finally {
      setSaving(false);
    }
  }

  async function lockMove(entry: Movement) {
    if (!(await askConfirm({ title: "Lock transfer", message: "Lock this transfer? It cannot be changed after that.", confirmLabel: "Lock transfer", danger: true }))) return;
    try {
      await api(`/api/cash/movements/${entry.id}/lock`, { method: "POST", body: "{}" });
      await reload();
    } catch (err) {
      window.alert(errorMessage(err, "Could not lock that transfer."));
    }
  }

  return (
    <div className="page">
      <PageHeader
        back="/books"
        title="Cash & bank"
        lede="What each account holds from your opening date. Moving money between your own accounts doesn't change the total."
        action={
          <div className="cash-head-actions">
            <Button onClick={beginAccounts} disabled={!data} aria-label="Accounts and opening balances" title="Accounts and opening balances">
              <Icon name="bank" />
            </Button>
            <Button tone="primary" className="icon-only-btn" onClick={() => (onCard && selected ? payCard(selected) : beginMove())} disabled={!data} aria-label="Move money" title="Move money">
              <Icon name="transfer" />
            </Button>
          </div>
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
          <section className="account-cards" aria-label="Accounts">
            {held.map((account) => (
              <button
                key={account.id}
                data-account={account.id}
                type="button"
                className={account.id === data.account ? "account-card on" : "account-card"}
                aria-pressed={account.id === data.account}
                onClick={() => selectAccount(account.id)}
              >
                <span>
                  {account.kind === "cash" ? <Icon name="cash" /> : <BankLogo name={account.name} fallback={<Icon name="bank" />} />} {account.name}
                </span>
                <strong className={account.balanceCents < 0 ? "out" : undefined}>{money(account.balanceCents)}</strong>
              </button>
            ))}
          </section>
          <p className="account-total">
            Total <b className={totalCents < 0 ? "out" : undefined}>{money(totalCents)}</b>
          </p>

          <CreditCards
            cards={cards}
            selectedId={data.account}
            onSelect={selectAccount}
            onPay={payCard}
            onAdvance={cashAdvance}
            onChanged={async (next) => {
              if (next && next !== data.account) selectAccount(next);
              else await reload({ silent: true });
            }}
          />

          {onCard && selected ? (
            <p className="quiet">
              {selected.name} started with {money(selected.openingCents)} owed.
            </p>
          ) : !data.opening ? (
            <p className="quiet">Set opening balances with the bank button above, so these figures start from what you actually hold.</p>
          ) : selected ? (
            <p className="quiet">
              {selected.name} opened with {money(selected.openingCents)} on {formatDateShort(data.opening.openingOn)}.
            </p>
          ) : null}

          {activity.length > 0 ? <ListFind value={find} onChange={setFind} placeholder="Find title, note, or amount" label="Find cash activity" /> : null}
          {activity.length === 0 ? (
            <p className="empty">No activity in {selected?.name ?? "this account"} yet.</p>
          ) : shownActivity.length === 0 ? (
            <p className="empty">Nothing matches that find.</p>
          ) : (
            <PeekList swipe>
              {shownActivity.map((row) => {
                const move = row.kind === "move" ? data?.entries.find((entry) => entry.id === row.id) : null;
                return (
                <PeekRow
                  key={`${row.kind}-${row.id}`}
                  title={row.title}
                  meta={`${formatDateShort(row.on)}${row.note ? ` · ${row.note}` : ""}${row.locked ? " · Locked" : ""}`}
                  value={`${row.inflow ? "+" : "−"}${money(row.amountCents)}`}
                  onOpen={() => setDetailKey(`${row.kind}-${row.id}`)}
                  swipeId={`cash-${row.kind}-${row.id}`}
                  swipeStart={move && !move.locked ? [swipeBtn("lock", "Lock", "lock", "lock", () => void lockMove(move))] : []}
                  swipeEnd={move && !move.locked ? [swipeBtn("edit", "Edit", "pencil", "edit", () => beginMove(move))] : activityHref(row) ? [swipeBtn("open", "Open", "search", "open", () => setDetailKey(`${row.kind}-${row.id}`))] : []}
                />
                );
              })}
            </PeekList>
          )}
        </>
      ) : null}

      <BottomSheet open={Boolean(detail)} title={detail?.title ?? "Activity"} dialog onClose={() => setDetailKey(null)}>
        {detail ? (
          <div className="detail-sheet">
            <DetailList
              rows={[
                { label: "Amount", value: `${detail.inflow ? "+" : "−"}${money(detail.amountCents)}` },
                { label: "Date", value: formatDateShort(detail.on) },
                { label: "Kind", value: activityLabel(detail) },
                ...(detailMove
                  ? [
                      { label: "From", value: accountName(accounts, detailMove.fromAccount) },
                      { label: "To", value: accountName(accounts, detailMove.toAccount) },
                    ]
                  : []),
                { label: "Note", value: detail.note || "—" },
                ...(detailMove ? [{ label: "Lock", value: detailMove.locked ? "Locked" : "Open" }] : []),
                ...(activityHref(detail)
                  ? [{
                      label: "Entry",
                      value: (
                        <Link className="text-link" to={activityHref(detail)!}>
                          Open entry
                        </Link>
                      ),
                    }]
                  : []),
              ]}
            />
            {detailMove && !detailMove.locked ? (
              <div className="detail-actions">
                <button
                  className="icon-btn"
                  type="button"
                  aria-label="Edit"
                  title="Edit"
                  onClick={() => {
                    setDetailKey(null);
                    beginMove(detailMove);
                  }}
                >
                  <Icon name="pencil" />
                </button>
                <button className="icon-btn" type="button" aria-label="Lock" title="Lock" onClick={() => void lockMove(detailMove)}>
                  <Icon name="lock" />
                </button>
              </div>
            ) : null}
          </div>
        ) : null}
      </BottomSheet>

      <BottomSheet open={sheet === "move"} title={editing ? "Edit transfer" : payingCard ? "Pay card" : advancing ? "Cash advance" : "Move money"} onClose={() => setSheet(null)}>
        <form className="stack" onSubmit={(event) => void saveMove(event)}>
          {formError ? <Banner tone="error">{formError}</Banner> : null}
          <div className="move-accounts">
            <Field label="From">
              <AccountSelect withCards accounts={accounts} value={fromAccount} onChange={setFromAccount} />
            </Field>
            <button
              type="button"
              className="icon-btn move-swap"
              aria-label="Swap from and to"
              title="Swap"
              onClick={() => {
                setFromAccount(toAccount);
                setToAccount(fromAccount);
              }}
            >
              <Icon name="transfer" />
            </button>
            <Field label="To">
              <AccountSelect withCards accounts={accounts} value={toAccount} onChange={setToAccount} />
            </Field>
          </div>
          <Field label="Amount (₹)">
            <RupeeInput required value={amount} onChange={setAmount} />
          </Field>
          {payingCard && !editing ? <CardPayHint card={cards.find((card) => card.id === toAccount)!} onPick={(cents) => setAmount(paiseToInput(cents))} /> : null}
          <Field label="Date">
            <IndianDateInput label="Date" required value={movedOn} onChange={setMovedOn} />
          </Field>
          <Field label="Note (optional)">
            <input maxLength={240} value={note} onChange={(event) => setNote(event.target.value)} placeholder="ATM, NEFT, UPI…" />
          </Field>
          <SheetActions saving={saving} onCancel={() => setSheet(null)} actionLabel="Save" actionIcon="check" />
        </form>
      </BottomSheet>

      <BottomSheet open={sheet === "accounts"} title="Accounts" onClose={() => setSheet(null)}>
        <form className="stack" onSubmit={(event) => void saveAccounts(event)}>
          {formError ? <Banner tone="error">{formError}</Banner> : null}
          <p className="quiet">Name each bank account and enter what every account held at the start of the date below. Later entries are counted from that date.</p>
          <Field label="As of">
            <IndianDateInput label="As of" required value={openingOn} onChange={setOpeningOn} />
          </Field>
          <div className="account-drafts">
            {drafts.map((draft) => (
              <div key={draft.key} className="account-draft">
                <label>
                  <span>{draft.kind === "cash" ? "Cash" : "Bank name"}</span>
                  {draft.kind === "cash" ? (
                    <input value={draft.name} readOnly aria-label="Cash" />
                  ) : (
                    <input
                      required
                      minLength={2}
                      maxLength={40}
                      placeholder="e.g. HDFC"
                      value={draft.name}
                      onChange={(event) => changeDraft(draft.key, { name: event.target.value })}
                    />
                  )}
                </label>
                <label>
                  <span>Opening ₹</span>
                  <RupeeInput value={draft.opening} onChange={(value) => changeDraft(draft.key, { opening: value })} placeholder="0" />
                </label>
                {draft.fixed ? (
                  <span className="account-draft-gap" aria-hidden="true" />
                ) : (
                  <button
                    type="button"
                    className="icon-btn"
                    aria-label={`Remove ${draft.name || "this account"}`}
                    title="Remove"
                    onClick={() => void removeDraft(draft)}
                  >
                    <Icon name="x" />
                  </button>
                )}
              </div>
            ))}
          </div>
          <Button
            onClick={() =>
              setDrafts((list) => [...list, { key: `new-${Date.now()}`, name: "", opening: "", kind: "bank", fixed: false }])
            }
          >
            <Icon name="plus" /> Add bank account
          </Button>
          <SheetActions saving={saving} onCancel={() => setSheet(null)} actionLabel="Save accounts" actionIcon="check" />
        </form>
      </BottomSheet>
    </div>
  );
}

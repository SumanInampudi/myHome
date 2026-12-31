import { useEffect, useRef, useState, type FormEvent } from "react";
import { useSearchParams } from "react-router-dom";
import { AccountSelect, banksOf, lastBank, type AccountList } from "../accounts";
import { api, errorMessage } from "../api";
import { askConfirm } from "../confirm";
import { LockControl } from "../components/ledger/RowActions";
import { DetailList, PeekList, PeekRow } from "../components/PeekList";
import { Banner, BottomSheet, Button, Field, Icon, IndianDateInput, PageHeader, RupeeInput, SheetActions, useTitle, Skeleton } from "../components/ui";
import { formatDateLong, formatDateShort, money, paiseToInput, todayISO } from "../format";
import { swipeBtn } from "../listSwipe";
import { useLoad } from "../useLoad";

type FundEntry = {
  id: string;
  kind: "buy" | "sell";
  movedOn: string;
  amountCents: number;
  costCents: number;
  remainingCents: number;
  accountId: string | null;
  accountName: string | null;
  buyId: string | null;
  note: string;
  locked: boolean;
  beforeBooks: boolean;
};

type Fund = { id: string; name: string; investedCents: number; entries: FundEntry[] };
type FundPage = { openingOn: string | null; investedCents: number; funds: Fund[] };

export function Funds() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { data, error, loading, reload } = useLoad(() => api<FundPage>("/api/funds"));
  const accountsLoad = useLoad(() => api<AccountList>("/api/accounts"));
  const accounts = accountsLoad.data?.accounts ?? [];
  const [sheet, setSheet] = useState<"buy" | "sell" | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [fundId, setFundId] = useState<string | null>(null);
  const [entryId, setEntryId] = useState<string | null>(null);
  const [buyId, setBuyId] = useState("");
  const [name, setName] = useState("");
  const [pickedFund, setPickedFund] = useState("");
  const [movedOn, setMovedOn] = useState(todayISO);
  const [amount, setAmount] = useState("");
  const [cost, setCost] = useState("");
  const [accountId, setAccountId] = useState("");
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState("");
  const [newFundOpen, setNewFundOpen] = useState(false);
  const [newFundName, setNewFundName] = useState("");
  const [creatingFund, setCreatingFund] = useState(false);
  const freshFund = useRef("");
  const [renaming, setRenaming] = useState(false);
  const [rename, setRename] = useState("");
  useTitle("Investments · My Pocket");

  const funds = data?.funds ?? [];
  const openFund = funds.find((fund) => fund.id === fundId) ?? null;
  const openEntry = openFund?.entries.find((entry) => entry.id === entryId) ?? null;
  const openBuy = openEntry?.kind === "sell" ? openFund?.entries.find((entry) => entry.id === openEntry.buyId) ?? null : openEntry;
  const beforeBooks = Boolean(data?.openingOn && movedOn < data.openingOn);
  const sellBuy = funds.flatMap((fund) => fund.entries).find((entry) => entry.id === buyId) ?? null;
  const editingSale = editingId ? funds.flatMap((fund) => fund.entries).find((entry) => entry.id === editingId && entry.kind === "sell") ?? null : null;
  const sellAvailable = sellBuy ? sellBuy.remainingCents + (editingSale?.costCents ?? 0) : 0;
  function resetForm() {
    const unused = freshFund.current;
    freshFund.current = "";
    setSheet(null);
    setEditingId(null);
    setBuyId("");
    setName("");
    setPickedFund("");
    setMovedOn(todayISO());
    setAmount("");
    setCost("");
    setNote("");
    setFormError("");
    setNewFundOpen(false);
    setNewFundName("");
    if (unused) {
      void api(`/api/funds/${unused}`, { method: "DELETE" })
        .then(() => reload())
        .catch(() => {});
    }
  }

  useEffect(() => {
    if (!data) return;
    const focus = searchParams.get("focus");
    if (searchParams.get("new") === "1") {
      setSearchParams((params) => {
        params.delete("new");
        return params;
      }, { replace: true });
      beginBuy();
      return;
    }
    if (!focus) return;
    setSearchParams((params) => {
      params.delete("focus");
      return params;
    }, { replace: true });
    const fund = data.funds.find((item) => item.id === focus || item.entries.some((entry) => entry.id === focus));
    if (!fund) return;
    setFundId(fund.id);
    const entry = fund.entries.find((item) => item.id === focus);
    if (entry) setEntryId(entry.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- open once when asked
  }, [data, searchParams]);

  function beginBuy(fund?: Fund) {
    resetForm();
    setSheet("buy");
    setPickedFund(fund?.id ?? "");
    setName(fund?.name ?? "");
    setNewFundOpen(!fund && funds.length === 0);
    setAccountId(lastBank(accounts));
  }

  async function createFund() {
    const next = newFundName.trim();
    if (next.length < 2) {
      setFormError("Enter a fund name (at least 2 characters).");
      return;
    }
    setCreatingFund(true);
    setFormError("");
    try {
      const created = await api<{ id: string; name: string; created: boolean }>("/api/funds", {
        method: "POST",
        body: JSON.stringify({ name: next }),
      });
      setPickedFund(created.id);
      setName(created.name);
      freshFund.current = created.created ? created.id : "";
      setNewFundOpen(false);
      setNewFundName("");
      await reload();
    } catch (err) {
      setFormError(errorMessage(err, "Could not add that fund."));
    } finally {
      setCreatingFund(false);
    }
  }

  async function saveRename(event: FormEvent) {
    event.preventDefault();
    if (!openFund) return;
    const next = rename.trim();
    if (next.length < 2) {
      setFormError("Enter a fund name (at least 2 characters).");
      return;
    }
    if (next !== openFund.name) {
      const uses = openFund.entries.length === 1 ? "1 investment" : `${openFund.entries.length} investments`;
      const ok = await askConfirm({
        title: "Rename fund",
        message: `“${openFund.name}” is used on ${uses}. Renaming it to “${next}” will change the name on every one of them.`,
        confirmLabel: "Rename",
      });
      if (!ok) return;
    }
    setSaving(true);
    setFormError("");
    try {
      await api(`/api/funds/${openFund.id}`, { method: "PATCH", body: JSON.stringify({ name: next }) });
      setRenaming(false);
      await reload();
    } catch (err) {
      setFormError(errorMessage(err, "Could not rename that fund."));
    } finally {
      setSaving(false);
    }
  }

  function beginEdit(entry: FundEntry, fund: Fund) {
    if (entry.locked) {
      setFormError("That investment is locked and cannot be changed.");
      return;
    }
    resetForm();
    setEditingId(entry.id);
    setSheet(entry.kind);
    setPickedFund(fund.id);
    setName(fund.name);
    setMovedOn(entry.movedOn);
    setAmount(paiseToInput(entry.amountCents));
    setCost(paiseToInput(entry.costCents));
    setAccountId(entry.accountId ?? lastBank(accounts));
    setNote(entry.note);
    setBuyId(entry.buyId ?? "");
    setEntryId(null);
  }

  function beginSell(entry: FundEntry, fund: Fund) {
    resetForm();
    setSheet("sell");
    setPickedFund(fund.id);
    setBuyId(entry.id);
    setCost(paiseToInput(entry.remainingCents));
    setAccountId(lastBank(accounts));
    setEntryId(null);
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setFormError("");
    try {
      await api(editingId ? `/api/funds/entries/${editingId}` : "/api/funds/entries", {
        method: editingId ? "PATCH" : "POST",
        body: JSON.stringify({
          kind: sheet,
          fundId: pickedFund || undefined,
          fundName: pickedFund ? undefined : name,
          buyId: sheet === "sell" ? buyId : undefined,
          movedOn,
          amount,
          cost: sheet === "sell" ? cost : undefined,
          accountId: sheet === "buy" && beforeBooks ? undefined : accountId,
          note,
        }),
      });
      freshFund.current = "";
      resetForm();
      await reload();
    } catch (err) {
      setFormError(errorMessage(err, "Could not save that investment."));
    } finally {
      setSaving(false);
    }
  }

  async function lockEntry(entry: FundEntry) {
    if (entry.locked) return;
    if (!(await askConfirm({ title: "Lock investment", message: "Lock this investment? It cannot be changed or deleted after that.", confirmLabel: "Lock investment", danger: true }))) return;
    try {
      await api(`/api/funds/entries/${entry.id}/lock`, { method: "POST", body: "{}" });
      await reload();
    } catch (err) {
      setFormError(errorMessage(err, "Could not lock that investment."));
    }
  }

  async function removeEntry(entry: FundEntry) {
    if (entry.locked) return;
    const ok = await askConfirm({
      title: entry.kind === "buy" ? "Remove purchase" : "Remove sale",
      message: entry.beforeBooks ? "Remove this purchase? Bank balances will not change." : "Remove this entry? The bank balance will change back.",
      confirmLabel: "Remove",
      danger: true,
    });
    if (!ok) return;
    try {
      await api(`/api/funds/entries/${entry.id}`, { method: "DELETE" });
      setEntryId(null);
      await reload();
    } catch (err) {
      setFormError(errorMessage(err, "Could not remove that entry."));
    }
  }

  function lineMeta(entry: FundEntry): string {
    const sold = entry.kind === "buy" && entry.remainingCents < entry.costCents;
    return [
      formatDateShort(entry.movedOn),
      entry.accountName ?? (entry.beforeBooks ? "Before books" : ""),
      entry.note,
      sold ? `${money(entry.remainingCents)} left` : "",
      entry.locked ? "Locked" : "",
    ]
      .filter(Boolean)
      .join(" · ");
  }

  return (
    <div className="page">
      <PageHeader
        back="/books"
        title="Investments"
        lede={
          data
            ? `${money(data.investedCents)} still invested. Open a fund, then a purchase, to sell, edit, or lock that line.`
            : "Mutual funds and other investments."
        }
        action={
          <Button tone="primary" className="btn-icon" onClick={() => beginBuy()} aria-label="Add investment" title="Add investment">
            <Icon name="plus" />
          </Button>
        }
      />
      {error ? <Banner tone="error">{error}</Banner> : null}
      {formError && !sheet ? <Banner tone="error">{formError}</Banner> : null}
      {loading && !data ? <Skeleton label="Loading investments…" /> : null}
      {data && funds.length === 0 ? <p className="empty">No investments yet.</p> : null}
      {funds.length > 0 ? (
        <div className="fund-cards">
          {funds.map((fund) => {
            const purchases = fund.entries.filter((entry) => entry.kind === "buy").length;
            return (
              <button
                key={fund.id}
                type="button"
                className="fund-card"
                onClick={() => {
                  setFundId(fund.id);
                  setEntryId(null);
                }}
              >
                <span>{fund.name}</span>
                <strong>{money(fund.investedCents)}</strong>
                <small>{purchases === 1 ? "1 purchase" : `${purchases} purchases`}</small>
              </button>
            );
          })}
        </div>
      ) : null}

      <BottomSheet
        open={Boolean(openFund) && !entryId && !sheet}
        title={openFund?.name ?? "Fund"}
        dialog
        onClose={() => {
          setFundId(null);
          setRenaming(false);
          setFormError("");
        }}
      >
        {openFund ? (
          <div className="detail-sheet">
            {formError ? <Banner tone="error">{formError}</Banner> : null}
            {renaming ? (
              <form className="sheet-stack" onSubmit={(event) => void saveRename(event)}>
                <Field label="Fund name" wide>
                  <input required minLength={2} maxLength={80} aria-label="Fund name" value={rename} onChange={(event) => setRename(event.target.value)} />
                </Field>
                <SheetActions saving={saving} onCancel={() => setRenaming(false)} actionLabel="Save name" actionIcon="check" />
              </form>
            ) : (
              <DetailList rows={[{ label: "Still invested", value: money(openFund.investedCents) }]} />
            )}
            <PeekList swipe>
              {openFund.entries.map((entry) => (
                <PeekRow
                  key={entry.id}
                  title={entry.kind === "buy" ? (entry.remainingCents === 0 ? "Sold" : "Bought") : "Sold"}
                  meta={lineMeta(entry)}
                  value={entry.kind === "buy" ? money(entry.remainingCents) : `+${money(entry.amountCents)}`}
                  onOpen={() => setEntryId(entry.id)}
                  swipeId={`fund-${entry.id}`}
                  swipeStart={entry.kind === "buy" && entry.remainingCents > 0 ? [swipeBtn("sale", "Sell", "cash", "sale", () => beginSell(entry, openFund))] : []}
                  swipeEnd={entry.locked ? [] : [swipeBtn("lock", "Lock", "lock", "lock", () => void lockEntry(entry)), swipeBtn("edit", "Edit", "pencil", "edit", () => beginEdit(entry, openFund))]}
                />
              ))}
            </PeekList>
            {renaming ? null : (
              <div className="detail-actions">
                <button
                  className="icon-btn"
                  type="button"
                  aria-label="Rename fund"
                  title="Rename fund"
                  onClick={() => {
                    setRename(openFund.name);
                    setRenaming(true);
                    setFormError("");
                  }}
                >
                  <Icon name="pencil" />
                </button>
                <Button onClick={() => beginBuy(openFund)}>Buy more</Button>
              </div>
            )}
          </div>
        ) : null}
      </BottomSheet>

      <BottomSheet open={Boolean(openEntry) && !sheet} title={openEntry?.kind === "sell" ? "Sale" : "Purchase"} dialog onClose={() => setEntryId(null)}>
        {openEntry && openFund ? (
          <div className="detail-sheet">
            <DetailList
              rows={[
                { label: "Fund", value: openFund.name },
                { label: "Date", value: formatDateLong(openEntry.movedOn) },
                { label: openEntry.kind === "buy" ? "Invested" : "Received", value: money(openEntry.amountCents) },
                ...(openEntry.kind === "buy"
                  ? [{ label: "Still invested", value: money(openEntry.remainingCents) }]
                  : [
                      { label: "Invested amount sold", value: money(openEntry.costCents) },
                      { label: "From purchase", value: openBuy ? formatDateLong(openBuy.movedOn) : "—" },
                    ]),
                {
                  label: "Account",
                  value: openEntry.accountName ?? (openEntry.beforeBooks ? "Before books, bank unchanged" : "—"),
                },
                { label: "Note", value: openEntry.note || "—" },
                { label: "Status", value: openEntry.locked ? "Locked" : "Can be edited" },
              ]}
            />
            <div className="detail-actions">
              <LockControl locked={openEntry.locked} onLock={openEntry.locked ? undefined : () => void lockEntry(openEntry)} />
              {openEntry.locked ? null : (
                <button className="icon-btn" type="button" aria-label="Edit" title="Edit" onClick={() => beginEdit(openEntry, openFund)}>
                  <Icon name="pencil" />
                </button>
              )}
              {openEntry.kind === "buy" && openEntry.remainingCents > 0 ? (
                <Button tone="primary" onClick={() => beginSell(openEntry, openFund)}>
                  Sell
                </Button>
              ) : null}
              {openEntry.locked ? null : (
                <button className="icon-btn danger" type="button" aria-label="Remove" title="Remove" onClick={() => void removeEntry(openEntry)}>
                  <Icon name="trash" />
                </button>
              )}
            </div>
          </div>
        ) : null}
      </BottomSheet>

      <BottomSheet open={sheet === "buy"} title={editingId ? "Edit purchase" : "Add investment"} onClose={resetForm}>
        {formError ? <Banner tone="error">{formError}</Banner> : null}
        <form className="form-grid sheet-stack" onSubmit={(event) => void save(event)}>
          {editingId ? (
            <Field label="Fund name" wide>
              <input value={name} readOnly aria-label="Fund name" />
            </Field>
          ) : newFundOpen ? (
            <Field label="New fund name" wide>
              <div className="lookup-inline">
                <input
                  autoFocus
                  aria-label="New fund name"
                  placeholder="e.g. DSP Nifty 50 Index Fund"
                  maxLength={80}
                  value={newFundName}
                  disabled={creatingFund}
                  onChange={(event) => setNewFundName(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") {
                      event.preventDefault();
                      void createFund();
                    }
                  }}
                />
                <Button size="small" tone="primary" type="button" disabled={creatingFund} onClick={() => void createFund()}>
                  {creatingFund ? "…" : "Add"}
                </Button>
                {funds.length > 0 ? (
                  <button className="text-btn" type="button" disabled={creatingFund} onClick={() => { setNewFundOpen(false); setNewFundName(""); }}>
                    Cancel
                  </button>
                ) : null}
              </div>
            </Field>
          ) : (
            <Field label="Fund name" wide>
              <select
                required
                aria-label="Fund name"
                value={pickedFund}
                onChange={(event) => {
                  if (event.target.value === "__new_fund__") {
                    setNewFundOpen(true);
                    return;
                  }
                  const fund = funds.find((item) => item.id === event.target.value);
                  setPickedFund(event.target.value);
                  setName(fund?.name ?? "");
                }}
              >
                <option value="">Choose</option>
                <option value="__new_fund__">+ New fund…</option>
                {funds.map((fund) => (
                  <option key={fund.id} value={fund.id}>
                    {fund.name}
                  </option>
                ))}
              </select>
            </Field>
          )}
          <Field label="Date">
            <IndianDateInput required label="Date" value={movedOn} onChange={setMovedOn} />
          </Field>
          <Field label="Amount (INR)">
            <RupeeInput required value={amount} onChange={setAmount} />
          </Field>
          {beforeBooks ? (
            <p className="quiet">This date is before your books started, so the bank balance will not change.</p>
          ) : (
            <Field label="Paid from" wide>
              <AccountSelect accounts={accounts} value={accountId || banksOf(accounts)[0]?.id || ""} onChange={setAccountId} />
            </Field>
          )}
          <Field label="Note" wide>
            <input maxLength={400} placeholder="SIP, lumpsum…" value={note} onChange={(event) => setNote(event.target.value)} />
          </Field>
          <SheetActions saving={saving} onCancel={resetForm} actionLabel="Save" actionIcon="check" />
        </form>
      </BottomSheet>

      <BottomSheet open={sheet === "sell"} title={editingId ? "Edit sale" : sellBuy ? `Sell ${formatDateShort(sellBuy.movedOn)} purchase` : "Sell"} onClose={resetForm}>
        {formError ? <Banner tone="error">{formError}</Banner> : null}
        <form className="form-grid sheet-stack" onSubmit={(event) => void save(event)}>
          {sellBuy ? <p className="quiet">{money(sellAvailable)} still invested on this line.</p> : null}
          <Field label="Date">
            <IndianDateInput required label="Date" value={movedOn} onChange={setMovedOn} />
          </Field>
          <Field label="Money received (INR)">
            <RupeeInput required value={amount} onChange={setAmount} />
          </Field>
          <Field label="Invested amount sold (INR)">
            <RupeeInput required value={cost} onChange={setCost} />
          </Field>
          <Field label="Received in" wide>
            <AccountSelect accounts={accounts} value={accountId || banksOf(accounts)[0]?.id || ""} onChange={setAccountId} />
          </Field>
          <Field label="Note" wide>
            <input maxLength={400} placeholder="Optional" value={note} onChange={(event) => setNote(event.target.value)} />
          </Field>
          <SheetActions saving={saving} onCancel={resetForm} actionLabel="Save sale" actionIcon="check" />
        </form>
      </BottomSheet>
    </div>
  );
}

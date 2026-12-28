import { useMemo, useState, type FormEvent } from "react";
import { AccountSelect, banksOf, lastBank, type AccountList } from "../accounts";
import { api, errorMessage } from "../api";
import { askConfirm } from "../confirm";
import { DetailList, PeekList, PeekRow } from "../components/PeekList";
import { Banner, BottomSheet, Button, Field, Icon, IndianDateInput, PageHeader, RupeeInput, SheetActions, useTitle } from "../components/ui";
import { formatDateLong, formatDateShort, money, paiseToInput, todayISO } from "../format";
import { useLoad } from "../useLoad";

type FundEntry = {
  id: string;
  kind: "buy" | "sell";
  movedOn: string;
  amountCents: number;
  costCents: number;
  accountId: string | null;
  accountName: string | null;
  note: string;
  beforeBooks: boolean;
};

type Fund = { id: string; name: string; investedCents: number; entries: FundEntry[] };
type FundPage = { openingOn: string | null; investedCents: number; funds: Fund[] };

export function Funds() {
  const { data, error, loading, reload } = useLoad(() => api<FundPage>("/api/funds"));
  const accountsLoad = useLoad(() => api<AccountList>("/api/accounts"));
  const accounts = accountsLoad.data?.accounts ?? [];
  const [sheet, setSheet] = useState<"buy" | "sell" | null>(null);
  const [fundId, setFundId] = useState<string | null>(null);
  const [entryId, setEntryId] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [pickedFund, setPickedFund] = useState("");
  const [movedOn, setMovedOn] = useState(todayISO);
  const [amount, setAmount] = useState("");
  const [cost, setCost] = useState("");
  const [accountId, setAccountId] = useState("");
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState("");
  useTitle("Investments · My Pocket");

  const funds = data?.funds ?? [];
  const openFund = funds.find((fund) => fund.id === fundId) ?? null;
  const openEntry = openFund?.entries.find((entry) => entry.id === entryId) ?? null;
  const beforeBooks = Boolean(data?.openingOn && movedOn < data.openingOn);
  const sellFund = funds.find((fund) => fund.id === pickedFund) ?? null;

  const fundNames = useMemo(() => funds.map((fund) => fund.name), [funds]);

  function resetForm() {
    setSheet(null);
    setName("");
    setPickedFund("");
    setMovedOn(todayISO());
    setAmount("");
    setCost("");
    setNote("");
    setFormError("");
  }

  function beginBuy(fund?: Fund) {
    resetForm();
    setSheet("buy");
    setPickedFund(fund?.id ?? "");
    setName(fund?.name ?? "");
    setAccountId(lastBank(accounts));
  }

  function beginSell(fund: Fund) {
    resetForm();
    setSheet("sell");
    setPickedFund(fund.id);
    setCost(paiseToInput(fund.investedCents));
    setAccountId(lastBank(accounts));
    setFundId(null);
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setFormError("");
    try {
      await api("/api/funds/entries", {
        method: "POST",
        body: JSON.stringify({
          kind: sheet,
          fundId: pickedFund || undefined,
          fundName: pickedFund ? undefined : name,
          movedOn,
          amount,
          cost: sheet === "sell" ? cost : undefined,
          accountId: sheet === "buy" && beforeBooks ? undefined : accountId,
          note,
        }),
      });
      resetForm();
      await reload();
    } catch (err) {
      setFormError(errorMessage(err, "Could not save that investment."));
    } finally {
      setSaving(false);
    }
  }

  async function removeEntry(entry: FundEntry) {
    const ok = await askConfirm({
      title: entry.kind === "buy" ? "Remove purchase" : "Remove sale",
      message: entry.beforeBooks
        ? "Remove this purchase? Bank balances will not change."
        : "Remove this entry? The bank balance will change back.",
      confirmLabel: "Remove",
      danger: true,
    });
    if (!ok) return;
    try {
      await api(`/api/funds/entries/${entry.id}`, { method: "DELETE" });
      setEntryId(null);
      setFundId(null);
      await reload();
    } catch (err) {
      setFormError(errorMessage(err, "Could not remove that entry."));
    }
  }

  return (
    <div className="page">
      <PageHeader
        back="/books"
        title="Investments"
        lede={
          data
            ? `${money(data.investedCents)} invested. Purchases before ${data.openingOn ? formatDateShort(data.openingOn) : "the opening date"} do not change the bank.`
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
      {loading && !data ? <p className="empty">Loading investments…</p> : null}
      {data && funds.length === 0 ? <p className="empty">No investments yet.</p> : null}
      {funds.length > 0 ? (
        <PeekList>
          {funds.map((fund) => (
            <PeekRow
              key={fund.id}
              title={fund.name}
              meta={`${fund.entries.length} ${fund.entries.length === 1 ? "entry" : "entries"}`}
              value={money(fund.investedCents)}
              onOpen={() => {
                setFundId(fund.id);
                setEntryId(null);
              }}
            />
          ))}
        </PeekList>
      ) : null}

      <BottomSheet open={Boolean(openFund) && !entryId} title={openFund?.name ?? "Fund"} dialog onClose={() => setFundId(null)}>
        {openFund ? (
          <div className="detail-sheet">
            <DetailList rows={[{ label: "Invested", value: money(openFund.investedCents) }]} />
            <PeekList>
              {openFund.entries.map((entry) => (
                <PeekRow
                  key={entry.id}
                  title={entry.kind === "buy" ? "Bought" : "Sold"}
                  meta={`${formatDateShort(entry.movedOn)}${entry.accountName ? ` · ${entry.accountName}` : entry.beforeBooks ? " · Before books" : ""}${entry.note ? ` · ${entry.note}` : ""}`}
                  value={entry.kind === "buy" ? money(entry.amountCents) : `+${money(entry.amountCents)}`}
                  onOpen={() => setEntryId(entry.id)}
                />
              ))}
            </PeekList>
            <div className="detail-actions">
              <Button onClick={() => beginBuy(openFund)}>Buy more</Button>
              <Button tone="primary" onClick={() => beginSell(openFund)} disabled={openFund.investedCents <= 0}>
                Sell
              </Button>
            </div>
          </div>
        ) : null}
      </BottomSheet>

      <BottomSheet open={Boolean(openEntry)} title={openEntry?.kind === "sell" ? "Sale" : "Purchase"} dialog onClose={() => setEntryId(null)}>
        {openEntry && openFund ? (
          <div className="detail-sheet">
            <DetailList
              rows={[
                { label: "Fund", value: openFund.name },
                { label: "Date", value: formatDateLong(openEntry.movedOn) },
                { label: openEntry.kind === "buy" ? "Invested" : "Received", value: money(openEntry.amountCents) },
                ...(openEntry.kind === "sell" ? [{ label: "Invested amount sold", value: money(openEntry.costCents) }] : []),
                {
                  label: "Account",
                  value: openEntry.accountName ?? (openEntry.beforeBooks ? "Before books, bank unchanged" : "—"),
                },
                { label: "Note", value: openEntry.note || "—" },
              ]}
            />
            <div className="detail-actions">
              <button className="icon-btn danger" type="button" aria-label="Remove" title="Remove" onClick={() => void removeEntry(openEntry)}>
                <Icon name="trash" />
              </button>
            </div>
          </div>
        ) : null}
      </BottomSheet>

      <BottomSheet open={sheet === "buy"} title="Add investment" onClose={resetForm}>
        {formError ? <Banner tone="error">{formError}</Banner> : null}
        <form className="form-grid sheet-stack" onSubmit={(event) => void save(event)}>
          <Field label="Fund" wide>
            {pickedFund ? (
              <input value={name} readOnly aria-label="Fund" />
            ) : (
              <input
                required
                minLength={2}
                maxLength={80}
                list="fund-names"
                placeholder="e.g. DSP Nifty 50 Index Fund"
                value={name}
                onChange={(event) => setName(event.target.value)}
              />
            )}
            <datalist id="fund-names">
              {fundNames.map((fundName) => (
                <option key={fundName} value={fundName} />
              ))}
            </datalist>
          </Field>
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

      <BottomSheet open={sheet === "sell"} title={sellFund ? `Sell ${sellFund.name}` : "Sell"} onClose={resetForm}>
        {formError ? <Banner tone="error">{formError}</Banner> : null}
        <form className="form-grid sheet-stack" onSubmit={(event) => void save(event)}>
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

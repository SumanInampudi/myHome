import { PersonName, PersonPick } from "../components/Avatar";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { api, errorMessage } from "../api";
import { flyMoney, flyPays } from "../components/ledger/moneyFlight";
import { Banner, Boot, BottomSheet, Button, IndianDateInput, PageHeader, RupeeInput, useTitle } from "../components/ui";
import { formatDateLong, money, paiseToInput, todayISO } from "../format";
import { useLoad } from "../useLoad";

const STATION = "";

type SettleLine = {
  name: string;
  investedCents: number;
  receivedCents: number;
  fairCents: number;
  gapCents: number;
  entitledCents: number;
};

type SettlementRow = {
  id: string;
  fromName: string | null;
  toName: string;
  amountCents: number;
  settledOn: string;
  note: string;
  enteredByName: string;
};

type SettlePage = {
  keptCents: number;
  paidOutCents: number;
  stillInStationCents: number;
  parties: string[];
  lines: SettleLine[];
  transfers: { from: string; to: string; amountCents: number }[];
  settlements: SettlementRow[];
};

export function Settlement() {
  const { data, error, loading, reload } = useLoad(() => api<SettlePage>("/api/settle"));
  const [fromName, setFromName] = useState(STATION);
  const [toName, setToName] = useState("");
  const [amount, setAmount] = useState("");
  const [settledOn, setSettledOn] = useState(todayISO);
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState("");
  const [open, setOpen] = useState(false);
  const amountRef = useRef<HTMLInputElement>(null);
  useTitle("Settlement · EvLeaf");

  const lines = useMemo(() => {
    return [...(data?.lines ?? [])]
      .filter((line) => line.investedCents > 0 || line.receivedCents !== 0 || line.entitledCents !== 0)
      .sort((a, b) => b.investedCents - a.investedCents || a.name.localeCompare(b.name));
  }, [data?.lines]);

  const suggestion = data?.transfers[0] ?? null;

  useEffect(() => {
    if (!suggestion) return;
    const timer = window.setTimeout(() => flyPays(money(suggestion.amountCents)), 240);
    return () => window.clearTimeout(timer);
  }, [suggestion?.from, suggestion?.to, suggestion?.amountCents]);
  const stationDue = useMemo(() => {
    if (!data || suggestion) return null;
    const owed = lines
      .map((line) => ({ name: line.name, dueCents: line.entitledCents - line.receivedCents }))
      .filter((row) => row.dueCents > 0)
      .sort((a, b) => b.dueCents - a.dueCents);
    return owed[0] ?? null;
  }, [data, suggestion, lines]);

  function beginSuggested() {
    setFormError("");
    setSettledOn(todayISO());
    setNote("");
    if (suggestion) {
      setFromName(suggestion.from);
      setToName(suggestion.to);
      setAmount(paiseToInput(suggestion.amountCents));
    } else if (stationDue) {
      setFromName(STATION);
      setToName(stationDue.name);
      setAmount(paiseToInput(stationDue.dueCents));
    } else {
      setFromName(STATION);
      setToName(lines[0]?.name ?? "");
      setAmount("");
    }
    setOpen(true);
  }

  function resetForm() {
    setOpen(false);
    setFromName(STATION);
    setToName("");
    setAmount("");
    setNote("");
    setSettledOn(todayISO());
    setFormError("");
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setFormError("");
    setSaving(true);
    try {
      const launch = amountRef.current?.getBoundingClientRect() ?? null;
      const saved = await api<SettlePage>("/api/settlements", {
        method: "POST",
        body: JSON.stringify({
          fromName: fromName || null,
          toName,
          amount,
          settledOn,
          note,
        }),
      });
      resetForm();
      await reload();
      if (launch) flyMoney(launch, saved.settlements[0]?.amountCents ?? 0, ["[data-settle-station]"]);
    } catch (err) {
      setFormError(errorMessage(err, "Could not record that settlement."));
    } finally {
      setSaving(false);
    }
  }

  if (loading && !data) return <Boot inline label="Loading settlement…" />;

  const parties = data?.parties ?? [];
  const investedTotal = lines.reduce((sum, line) => sum + line.investedCents, 0);

  return (
    <div className="page settle-page">
      <PageHeader
        back="/books"
        title="Settlement"
        lede="Share of profit follows who invested. Record a payout when cash actually moves."
        action={
          <Button tone="primary" onClick={beginSuggested} disabled={!data}>
            Record payout
          </Button>
        }
      />

      {error ? (
        <>
          <Banner tone="error">{error}</Banner>
          <Button onClick={() => void reload()}>Try again</Button>
        </>
      ) : null}
      {formError && !open ? <Banner tone="error">{formError}</Banner> : null}

      {data ? (
        <>
          <div className={`settle-board ${lines.length === 2 ? "two" : ""}`}>
            {lines.map((line, index) => {
              const due = line.entitledCents - line.receivedCents;
              const share = investedTotal > 0 ? (line.investedCents / investedTotal) * 100 : 0;
              const receivedPct =
                line.entitledCents > 0 ? Math.min(100, Math.max(0, (line.receivedCents / line.entitledCents) * 100)) : line.receivedCents > 0 ? 100 : 0;
              const highlight =
                suggestion && (suggestion.from === line.name || suggestion.to === line.name)
                  ? suggestion.to === line.name
                    ? "owed"
                    : "owes"
                  : stationDue?.name === line.name
                    ? "owed"
                    : "";
              return (
                <article
                  key={line.name}
                  className={`settle-side ${highlight}`}
                  data-settle-from={highlight === "owes" ? "" : undefined}
                  data-settle-to={highlight === "owed" ? "" : undefined}
                >
                  <header>
                    <h2><PersonName name={line.name} /></h2>
                    <span>{share.toFixed(0)}% invested</span>
                  </header>
                  <p className="settle-due-label">{due > 0 ? "Still due" : due < 0 ? "Taken extra" : "Even"}</p>
                  <strong className={due > 0 ? "in" : due < 0 ? "down" : ""}>{money(Math.abs(due))}</strong>
                  <div className="settle-meter" aria-hidden="true">
                    <i style={{ width: `${receivedPct}%` }} />
                  </div>
                  <p className="settle-meter-note">
                    Received {money(line.receivedCents)} of {money(line.entitledCents)}
                  </p>
                  {index === 0 && lines.length === 2 ? (
                    <span className="settle-vs" aria-hidden="true">
                      {suggestion ? "pays" : "·"}
                    </span>
                  ) : null}
                </article>
              );
            })}
          </div>

          <section className="settle-pocket">
            <div>
              <span>In the station</span>
              <b data-settle-station className={data.stillInStationCents < 0 ? "down" : ""}>
                {money(data.stillInStationCents)}
              </b>
            </div>
            <div>
              <span>Profit</span>
              <b>{money(data.keptCents)}</b>
            </div>
            <div>
              <span>Paid out</span>
              <b>{money(data.paidOutCents)}</b>
            </div>
            <div className="settle-next">
              {suggestion ? (
                <>
                  <span>
                    <PersonName name={suggestion.from} /> → <PersonName name={suggestion.to} />
                  </span>
                  <b>{money(suggestion.amountCents)}</b>
                </>
              ) : stationDue ? (
                <>
                  <span>Station → <PersonName name={stationDue.name} /></span>
                  <b>{money(stationDue.dueCents)}</b>
                </>
              ) : (
                <>
                  <span>Next move</span>
                  <b>Settled</b>
                </>
              )}
            </div>
          </section>

          {!suggestion && !stationDue && !open ? (
            <div className="settle-empty">
              <p>Nothing due right now. Partners are even on the books.</p>
              <Button size="small" tone="primary" onClick={beginSuggested}>
                Record a payout anyway
              </Button>
            </div>
          ) : null}

          <section className="settle-log">
            <h2>Payouts</h2>
            {data.settlements.length === 0 ? (
              <div className="settle-empty settle-empty-log">
                <p>No payouts recorded yet.</p>
                {!open ? (
                  <Button size="small" onClick={beginSuggested}>
                    Record first payout
                  </Button>
                ) : null}
              </div>
            ) : (
              <ul>
                {data.settlements.map((row) => (
                  <li key={row.id}>
                    <time>{formatDateLong(row.settledOn)}</time>
                    <span>
                      {row.fromName ? <PersonName name={row.fromName} /> : "Station"} → <PersonName name={row.toName} />
                      {row.note ? <i>{row.note}</i> : null}
                    </span>
                    <b>{money(row.amountCents)}</b>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      ) : null}

      <BottomSheet open={open} title="Record payout" onClose={resetForm}>
        {formError ? <Banner tone="error">{formError}</Banner> : null}
        <form className="expense-editor settle-editor sheet-stack" onSubmit={(event) => void onSubmit(event)}>
          <label className="exp-field">
            <span>Date</span>
            <IndianDateInput required label="Date" value={settledOn} onChange={setSettledOn} />
          </label>
          <label className="exp-field">
            <span>Amount</span>
            <RupeeInput ref={amountRef} required value={amount} onChange={setAmount} />
          </label>
          <label className="exp-field">
            <span>From</span>
            <PersonPick name={fromName}><select required aria-label="Who paid" value={fromName} onChange={(event) => setFromName(event.target.value)}>
              <option value={STATION}>Station</option>
              {parties.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select></PersonPick>
          </label>
          <label className="exp-field">
            <span>To</span>
            <PersonPick name={toName}><select required aria-label="Who received" value={toName} onChange={(event) => setToName(event.target.value)}>
              <option value="" disabled>
                Choose
              </option>
              {parties.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select></PersonPick>
          </label>
          <label className="exp-field">
            <span>Note</span>
            <input aria-label="Note" placeholder="Optional" maxLength={400} value={note} onChange={(event) => setNote(event.target.value)} />
          </label>
          <div className="sheet-actions">
            <Button type="button" onClick={resetForm} disabled={saving}>
              Cancel
            </Button>
            <Button tone="primary" type="submit" disabled={saving}>
              {saving ? "Saving…" : "Save payout"}
            </Button>
          </div>
        </form>
      </BottomSheet>
    </div>
  );
}

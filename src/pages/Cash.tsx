import { useState, type FormEvent } from "react";
import { api, errorMessage } from "../api";
import { DetailList, PeekList, PeekRow } from "../components/PeekList";
import { Banner, Boot, BottomSheet, Button, Field, Icon, IndianDateInput, PageHeader, RupeeInput, SheetActions, useTitle } from "../components/ui";
import { formatDateShort, money, paiseToInput, todayISO } from "../format";
import { useLoad } from "../useLoad";

type Movement = {
  id: string;
  movedOn: string;
  kind: "withdraw" | "deposit";
  amountCents: number;
  note: string;
  locked: boolean;
};

type CashPage = {
  today: string;
  opening: { openingOn: string; bankCents: number; cashCents: number } | null;
  cashCents: number;
  bankCents: number;
  cashSpentCents: number;
  withdrawnCents: number;
  depositedCents: number;
  entries: Movement[];
};

export function Cash() {
  const { data, error, loading, reload } = useLoad(() => api<CashPage>("/api/cash"));
  const [sheet, setSheet] = useState<"move" | "opening" | null>(null);
  const [editing, setEditing] = useState<Movement | null>(null);
  const [kind, setKind] = useState<"withdraw" | "deposit">("withdraw");
  const [movedOn, setMovedOn] = useState(todayISO);
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [openingOn, setOpeningOn] = useState(todayISO);
  const [openingBank, setOpeningBank] = useState("");
  const [openingCash, setOpeningCash] = useState("");
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState("");
  const [detailId, setDetailId] = useState<string | null>(null);
  useTitle("Cash · My Pocket");
  const detail = data?.entries.find((entry) => entry.id === detailId) ?? null;

  function beginMove(next: "withdraw" | "deposit", entry?: Movement) {
    setEditing(entry ?? null);
    setKind(entry?.kind ?? next);
    setMovedOn(entry?.movedOn ?? todayISO());
    setAmount(entry ? paiseToInput(entry.amountCents) : "");
    setNote(entry?.note ?? "");
    setFormError("");
    setSheet("move");
  }

  function beginOpening() {
    setOpeningOn(data?.opening?.openingOn ?? todayISO());
    setOpeningBank(data?.opening ? paiseToInput(data.opening.bankCents) : "");
    setOpeningCash(data?.opening ? paiseToInput(data.opening.cashCents) : "");
    setFormError("");
    setSheet("opening");
  }

  async function saveMove(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setFormError("");
    try {
      await api(editing ? `/api/cash/movements/${editing.id}` : "/api/cash/movements", {
        method: editing ? "PATCH" : "POST",
        body: JSON.stringify({ kind, movedOn, amount, note }),
      });
      setSheet(null);
      await reload();
    } catch (err) {
      setFormError(errorMessage(err, "Could not save that cash entry."));
    } finally {
      setSaving(false);
    }
  }

  async function saveOpening(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setFormError("");
    try {
      await api("/api/cash/opening", {
        method: "PUT",
        body: JSON.stringify({ openingOn, bank: openingBank, cash: openingCash }),
      });
      setSheet(null);
      await reload();
    } catch (err) {
      setFormError(errorMessage(err, "Could not save the opening balances."));
    } finally {
      setSaving(false);
    }
  }

  async function lockMove(entry: Movement) {
    if (!window.confirm("Lock this cash entry? It cannot be changed after that.")) return;
    try {
      await api(`/api/cash/movements/${entry.id}/lock`, { method: "POST", body: "{}" });
      await reload();
    } catch (err) {
      window.alert(errorMessage(err, "Could not lock that cash entry."));
    }
  }

  return (
    <div className="page">
      <PageHeader
        title="Cash"
        lede="Cash in hand rises when revenue is received as Cash, or when you withdraw. It falls when you spend cash or deposit it back to the bank. Money friends owe you stays in Owed to me and does not reduce the bank."
        action={
          <div className="cash-head-actions">
            <Button onClick={beginOpening} aria-label="Set opening balances" title="Set opening balances">
              <Icon name="bank" />
            </Button>
            <Button tone="primary" className="icon-only-btn" onClick={() => beginMove("withdraw")} aria-label="Withdraw cash" title="Withdraw cash">
              <Icon name="cash" />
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
          <section className="receivable-stats" aria-label="Cash summary">
            <div className="receivable-stat accent-repaid">
              <span className="receivable-stat-label"><Icon name="cash" /> Cash in hand</span>
              <strong className={data.cashCents < 0 ? "out" : "in"}>{money(data.cashCents)}</strong>
            </div>
            <div className="receivable-stat accent-lent">
              <span className="receivable-stat-label"><Icon name="bank" /> Bank</span>
              <strong>{money(data.bankCents)}</strong>
            </div>
            <div className="receivable-stat accent-owed">
              <span className="receivable-stat-label"><Icon name="history" /> Cash spent</span>
              <strong className="out">{money(data.cashSpentCents)}</strong>
            </div>
          </section>

          {!data.opening ? (
            <p className="quiet">Set opening bank and cash balances so these figures start from what you actually hold.</p>
          ) : (
            <p className="quiet">
              Opening on {formatDateShort(data.opening.openingOn)}: bank {money(data.opening.bankCents)}, cash {money(data.opening.cashCents)}.
              Withdrawn {money(data.withdrawnCents)}
              {data.depositedCents > 0 ? ` · deposited back ${money(data.depositedCents)}` : ""}.
            </p>
          )}

          <div className="cash-actions">
            <Button onClick={() => beginMove("deposit")}>
              <Icon name="bank" /> Deposit cash to bank
            </Button>
          </div>

          {data.entries.length === 0 ? (
            <p className="empty">No withdrawals yet. Record an ATM withdrawal to start the cash pocket.</p>
          ) : (
            <PeekList>
              {data.entries.map((entry) => (
                <PeekRow
                  key={entry.id}
                  title={entry.kind === "withdraw" ? "Withdrawn" : "Deposited to bank"}
                  meta={`${formatDateShort(entry.movedOn)}${entry.note ? ` · ${entry.note}` : ""}${entry.locked ? " · Locked" : ""}`}
                  value={`${entry.kind === "withdraw" ? "−" : "+"}${money(entry.amountCents)}`}
                  onOpen={() => setDetailId(entry.id)}
                />
              ))}
            </PeekList>
          )}
        </>
      ) : null}

      <BottomSheet open={Boolean(detail)} title={detail ? (detail.kind === "withdraw" ? "Withdrawn" : "Deposited to bank") : "Cash"} dialog onClose={() => setDetailId(null)}>
        {detail ? (
          <div className="detail-sheet">
            <DetailList
              rows={[
                { label: "Amount", value: `${detail.kind === "withdraw" ? "−" : "+"}${money(detail.amountCents)}` },
                { label: "Date", value: formatDateShort(detail.movedOn) },
                { label: "Move", value: detail.kind === "withdraw" ? "Bank → cash" : "Cash → bank" },
                { label: "Note", value: detail.note || "—" },
                { label: "Lock", value: detail.locked ? "Locked" : "Open" },
              ]}
            />
            {!detail.locked ? (
              <div className="detail-actions">
                <button
                  className="icon-btn"
                  type="button"
                  aria-label="Edit"
                  title="Edit"
                  onClick={() => {
                    setDetailId(null);
                    beginMove(detail.kind, detail);
                  }}
                >
                  <Icon name="pencil" />
                </button>
                <button className="icon-btn" type="button" aria-label="Lock" title="Lock" onClick={() => void lockMove(detail)}>
                  <Icon name="lock" />
                </button>
              </div>
            ) : null}
          </div>
        ) : null}
      </BottomSheet>

      <BottomSheet
        open={sheet === "move"}
        title={editing ? "Edit cash entry" : kind === "withdraw" ? "Withdraw cash" : "Deposit cash to bank"}
        onClose={() => setSheet(null)}
      >
        <form className="stack" onSubmit={(event) => void saveMove(event)}>
          {formError ? <Banner tone="error">{formError}</Banner> : null}
          <Field label="Amount (₹)">
            <RupeeInput required value={amount} onChange={setAmount} />
          </Field>
          <Field label="Date">
            <IndianDateInput label="Date" required value={movedOn} onChange={setMovedOn} />
          </Field>
          <Field label="Note (optional)">
            <input maxLength={240} value={note} onChange={(event) => setNote(event.target.value)} placeholder="ATM, branch…" />
          </Field>
          <SheetActions saving={saving} onCancel={() => setSheet(null)} actionLabel="Save" actionIcon="check" />
        </form>
      </BottomSheet>

      <BottomSheet open={sheet === "opening"} title="Opening balances" onClose={() => setSheet(null)}>
        <form className="stack" onSubmit={(event) => void saveOpening(event)}>
          {formError ? <Banner tone="error">{formError}</Banner> : null}
          <p className="quiet">Enter what you held at the start of this date. Later income, spending, loans, and cash movements are applied from this date onward.</p>
          <Field label="As of">
            <IndianDateInput label="As of" required value={openingOn} onChange={setOpeningOn} />
          </Field>
          <Field label="Bank (₹)">
            <RupeeInput value={openingBank} onChange={setOpeningBank} placeholder="0" />
          </Field>
          <Field label="Cash (₹)">
            <RupeeInput value={openingCash} onChange={setOpeningCash} placeholder="0" />
          </Field>
          <SheetActions saving={saving} onCancel={() => setSheet(null)} actionLabel="Save balances" actionIcon="check" />
        </form>
      </BottomSheet>
    </div>
  );
}

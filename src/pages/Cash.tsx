import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { api, errorMessage } from "../api";
import { askConfirm } from "../confirm";
import { DetailList, PeekList, PeekRow } from "../components/PeekList";
import { Banner, Boot, BottomSheet, Button, Field, Icon, IndianDateInput, PageHeader, RupeeInput, SheetActions, useTitle } from "../components/ui";
import { entryHref } from "../entryLinks";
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

type CashActivity = {
  id: string;
  kind: "withdraw" | "deposit" | "expense" | "revenue" | "borrowed" | "repaid";
  on: string;
  amountCents: number;
  title: string;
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
  activity: CashActivity[];
};

const cashIn = new Set<CashActivity["kind"]>(["withdraw", "revenue", "borrowed"]);

function activityHref(row: CashActivity): string | null {
  if (row.kind === "expense") return entryHref("expense", row.id);
  if (row.kind === "revenue") return entryHref("revenue", row.id);
  if (row.kind === "borrowed" || row.kind === "repaid") return "/books/payables";
  return null;
}

function activityLabel(row: CashActivity): string {
  if (row.kind === "expense") return "Cash expense";
  if (row.kind === "revenue") return "Cash received";
  if (row.kind === "borrowed") return "Borrowed as cash";
  if (row.kind === "repaid") return "Paid from cash";
  return row.kind === "withdraw" ? "Bank → cash" : "Cash → bank";
}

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
  const [detailKey, setDetailKey] = useState<string | null>(null);
  useTitle("Cash · My Pocket");
  const activity =
    data?.activity ??
    (data?.entries ?? []).map((entry) => ({
      id: entry.id,
      kind: entry.kind,
      on: entry.movedOn,
      amountCents: entry.amountCents,
      title: entry.kind === "withdraw" ? "Withdrawn" : "Deposited to bank",
      note: entry.note,
      locked: entry.locked,
    }));
  const detail = activity.find((row) => `${row.kind}-${row.id}` === detailKey) ?? null;
  const detailMove = detail && (detail.kind === "withdraw" || detail.kind === "deposit")
    ? data?.entries.find((entry) => entry.id === detail.id) ?? null
    : null;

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
    if (!(await askConfirm({ title: "Lock cash entry", message: "Lock this cash entry? It cannot be changed after that.", confirmLabel: "Lock entry", danger: true }))) return;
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
        back="/books"
        title="Cash"
        lede="Withdrawals add to cash in hand. Cash expenses, and cash put back in the bank, reduce it. Bank and cash together stay the same until the cash is spent."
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

          {activity.length === 0 ? (
            <p className="empty">No cash activity yet. Record a withdrawal, then spend it with payment Cash.</p>
          ) : (
            <PeekList>
              {activity.map((row) => (
                <PeekRow
                  key={`${row.kind}-${row.id}`}
                  title={row.title}
                  meta={`${formatDateShort(row.on)}${row.note ? ` · ${row.note}` : ""}${row.locked ? " · Locked" : ""}`}
                  value={`${cashIn.has(row.kind) ? "+" : "−"}${money(row.amountCents)}`}
                  onOpen={() => setDetailKey(`${row.kind}-${row.id}`)}
                />
              ))}
            </PeekList>
          )}
        </>
      ) : null}

      <BottomSheet open={Boolean(detail)} title={detail?.title ?? "Cash"} dialog onClose={() => setDetailKey(null)}>
        {detail ? (
          <div className="detail-sheet">
            <DetailList
              rows={[
                { label: "Amount", value: `${cashIn.has(detail.kind) ? "+" : "−"}${money(detail.amountCents)}` },
                { label: "Date", value: formatDateShort(detail.on) },
                { label: "Cash", value: activityLabel(detail) },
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
                    beginMove(detailMove.kind, detailMove);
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

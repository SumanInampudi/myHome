import { useEffect, useMemo, useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { api, upload, errorMessage } from "../api";
import { useAuth } from "../auth";
import { confirmClosedMonth, SaveCancelled } from "../closedMonth";
import { EntryMenu } from "../components/ledger/EntryMenu";
import { RowActions } from "../components/ledger/RowActions";
import { ReviewThread } from "../components/ledger/ReviewThread";
import { HistoryTip } from "../components/ledger/HistoryTip";
import { ReceiptLink } from "../components/ledger/ReceiptLink";
import { Banner, BottomSheet, Button, Icon, IndianDateInput, PageHeader, RupeeInput, useTitle } from "../components/ui";
import { formatDateLong, formatDateShort, money, paiseToInput, todayISO } from "../format";
import type { Investment, Partner } from "../types";
import { useFocusEntry } from "../useFocusEntry";
import { useLoad } from "../useLoad";

type InvestmentPage = { entries: Investment[]; partners: Partner[]; closedMonths: string[] };

type InvestorColumn = {
  key: string;
  name: string;
  partnerId: string | null;
  cents: number;
  entries: Investment[];
};

const ALLOWED_INVESTORS = ["bunnu", "suman"];

function isAllowedInvestor(name: string): boolean {
  return ALLOWED_INVESTORS.includes(name.trim().toLowerCase());
}

function allowedPartners(partners: Partner[]): Partner[] {
  return partners
    .filter((partner) => isAllowedInvestor(partner.name))
    .sort((left, right) => ALLOWED_INVESTORS.indexOf(left.name.trim().toLowerCase()) - ALLOWED_INVESTORS.indexOf(right.name.trim().toLowerCase()));
}

function buildColumns(partners: Partner[], entries: Investment[]): InvestorColumn[] {
  const byKey = new Map<string, InvestorColumn>();
  const partnerName = new Map(partners.map((partner) => [partner.id, partner.name]));

  for (const entry of entries) {
    const key = entry.investorUserId ?? `name:${entry.investorName}`;
    const current = byKey.get(key) ?? {
      key,
      name: entry.investorUserId ? (partnerName.get(entry.investorUserId) ?? entry.investorName) : entry.investorName,
      partnerId: entry.investorUserId,
      cents: 0,
      entries: [],
    };
    current.cents += entry.amountCents;
    current.entries.push(entry);
    byKey.set(key, current);
  }

  return [...byKey.values()]
    .map((column) => ({
      ...column,
      entries: [...column.entries].sort((left, right) => right.investedOn.localeCompare(left.investedOn) || right.createdAt.localeCompare(left.createdAt)),
    }))
    .sort((left, right) => right.cents - left.cents || left.name.localeCompare(right.name));
}

export function Investments() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { data, error, loading, reload } = useLoad(() => api<InvestmentPage>("/api/investments"));
  const [amount, setAmount] = useState("");
  const [investedOn, setInvestedOn] = useState(todayISO);
  const [note, setNote] = useState("");
  const [investorKey, setInvestorKey] = useState("");
  const [investorName, setInvestorName] = useState("");
  const [receiptFile, setReceiptFile] = useState<File | null>(null);
  const [fileKey, setFileKey] = useState(0);
  const [editing, setEditing] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [formError, setFormError] = useState("");
  const [saving, setSaving] = useState(false);
  const [reviewOpen, setReviewOpen] = useState<string | null>(null);
  const [lockPopId, setLockPopId] = useState<string | null>(null);
  const [clipTick, setClipTick] = useState(0);
  const [phone, setPhone] = useState(() => typeof window !== "undefined" && window.matchMedia("(max-width: 720px)").matches);
  const [tabKey, setTabKey] = useState("");
  useTitle("Investments · EvLeaf");

  useEffect(() => {
    const mq = window.matchMedia("(max-width: 720px)");
    const apply = () => setPhone(mq.matches);
    apply();
    mq.addEventListener("change", apply);
    return () => mq.removeEventListener("change", apply);
  }, []);

  const entries = data?.entries ?? [];
  const partners = data?.partners ?? [];
  const investorChoices = useMemo(() => allowedPartners(partners), [partners]);

  useEffect(() => {
    if (investorKey) return;
    if (user && investorChoices.some((partner) => partner.id === user.id)) {
      setInvestorKey(user.id);
      return;
    }
    if (investorChoices[0]) setInvestorKey(investorChoices[0].id);
  }, [investorKey, user, investorChoices]);
  const closedMonths = data?.closedMonths ?? [];
  const reviewCount = entries.filter((entry) => entry.needsReview).length;
  const total = entries.reduce((sum, entry) => sum + entry.amountCents, 0);
  const columns = useMemo(() => buildColumns(partners, entries), [partners, entries]);
  const editingEntry = entries.find((entry) => entry.id === editing);
  const { flashId, returnTo } = useFocusEntry(Boolean(data), (id) => entries.some((entry) => entry.id === id));
  const sheetOpen = adding || Boolean(editing);
  const activeColumn = columns.find((column) => column.key === tabKey) ?? columns[0] ?? null;

  useEffect(() => {
    if (columns.length === 0) return;
    if (!tabKey || !columns.some((column) => column.key === tabKey)) setTabKey(columns[0].key);
  }, [columns, tabKey]);

  useEffect(() => {
    if (!flashId) return;
    const column = columns.find((item) => item.entries.some((entry) => entry.id === flashId));
    if (column) setTabKey(column.key);
  }, [flashId, columns]);

  function resetForm() {
    setEditing(null);
    setAdding(false);
    setAmount("");
    setNote("");
    setInvestorName("");
    setInvestorKey(
      user && investorChoices.some((partner) => partner.id === user.id) ? user.id : (investorChoices[0]?.id ?? ""),
    );
    setInvestedOn(todayISO());
    setReceiptFile(null);
    setFileKey((key) => key + 1);
  }

  function beginAdd(partnerId?: string) {
    resetForm();
    if (partnerId && investorChoices.some((partner) => partner.id === partnerId)) setInvestorKey(partnerId);
    setAdding(true);
  }

  function beginEdit(entry: Investment) {
    if (entry.locked) {
      setFormError("That investment is locked and cannot be changed.");
      return;
    }
    setAdding(false);
    setEditing(entry.id);
    setAmount(paiseToInput(entry.amountCents));
    setInvestedOn(entry.investedOn);
    setNote(entry.note);
    setInvestorKey(entry.investorUserId ?? "other");
    setInvestorName(entry.investorUserId ? "" : entry.investorName);
    setReceiptFile(null);
    setFileKey((key) => key + 1);
    setFormError("");
  }

  async function lockInvestment(entry: Investment) {
    if (entry.locked) return;
    if (!window.confirm(`Lock this investment from ${entry.investorName}? It cannot be changed after that.`)) return;
    setFormError("");
    try {
      if (editing === entry.id) resetForm();
      await api(`/api/investments/${entry.id}/lock`, { method: "POST", body: "{}" });
      setLockPopId(entry.id);
      await reload();
      window.setTimeout(() => setLockPopId((id) => (id === entry.id ? null : id)), 720);
    } catch (err) {
      setFormError(errorMessage(err, "Could not lock that investment."));
    }
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (receiptFile && receiptFile.size > 5 * 1024 * 1024) {
      setFormError("Receipts must be 5 MB or smaller.");
      return;
    }
    const editingId = editing;
    if (editingId) {
      const previous = entries.find((entry) => entry.id === editingId);
      if (!confirmClosedMonth([investedOn, previous?.investedOn ?? ""], closedMonths)) return;
    }
    if (investorKey === "other" && !editingId) {
      setFormError("Choose Bunnu or Suman.");
      return;
    }
    setFormError("");
    setSaving(true);
    try {
      const saved = await api<Investment>(editingId ? `/api/investments/${editingId}` : "/api/investments", {
        method: editingId ? "PATCH" : "POST",
        body: JSON.stringify({
          amount,
          investedOn,
          note,
          investorUserId: investorKey === "other" ? null : investorKey,
          investorName: investorKey === "other" ? investorName : "",
        }),
      });
      if (receiptFile) {
        try {
          await upload(`/api/investments/${saved.id}/receipt`, receiptFile);
        } catch (err) {
          setAdding(false);
          setEditing(saved.id);
          setFormError(`Saved, but the receipt did not upload. ${errorMessage(err)}`);
          await reload();
          return;
        }
      }
      resetForm();
      await reload();
    } catch (err) {
      setFormError(errorMessage(err, "Could not save that investment."));
    } finally {
      setSaving(false);
    }
  }

  async function removeReceipt() {
    if (!editing) return;
    const previous = entries.find((entry) => entry.id === editing);
    if (!confirmClosedMonth([previous?.investedOn ?? ""], closedMonths)) return;
    setFormError("");
    try {
      await api(`/api/investments/${editing}/receipt`, { method: "DELETE" });
      await reload();
    } catch (err) {
      setFormError(errorMessage(err, "Could not remove that receipt."));
    }
  }

  async function addReviewNote(entry: Investment, note: string) {
    if (!confirmClosedMonth([entry.investedOn], closedMonths)) throw new SaveCancelled();
    await api(`/api/investments/${entry.id}/review-notes`, { method: "POST", body: JSON.stringify({ note }) });
    await reload();
  }

  async function clearReview(entry: Investment, note: string) {
    if (!confirmClosedMonth([entry.investedOn], closedMonths)) throw new SaveCancelled();
    await api(`/api/investments/${entry.id}/review`, {
      method: "PATCH",
      body: JSON.stringify({ needsReview: false, note }),
    });
    await reload();
  }

  const editor = (
    <form className="invest-editor sheet-stack" onSubmit={(event) => void onSubmit(event)}>
      <label className="exp-field">
        <span>Date</span>
        <IndianDateInput required label="Date" value={investedOn} onChange={setInvestedOn} />
      </label>
      <label className="exp-field">
        <span>Who invested</span>
        <select required aria-label="Who invested" value={investorKey} onChange={(event) => setInvestorKey(event.target.value)}>
          <option value="" disabled>
            Who invested
          </option>
          {investorChoices.map((partner) => (
            <option key={partner.id} value={partner.id}>
              {partner.name}
            </option>
          ))}
          {editingEntry && editingEntry.investorUserId && !investorChoices.some((partner) => partner.id === editingEntry.investorUserId) ? (
            <option value={editingEntry.investorUserId}>{editingEntry.investorName}</option>
          ) : null}
          {editingEntry && !editingEntry.investorUserId ? <option value="other">{editingEntry.investorName}</option> : null}
        </select>
      </label>
      <label className="exp-field">
        <span>Amount</span>
        <RupeeInput required value={amount} onChange={setAmount} />
      </label>
      <label className="exp-field">
        <span>Note</span>
        <input aria-label="Note" placeholder="Optional" maxLength={400} value={note} onChange={(event) => setNote(event.target.value)} />
      </label>
      <div className="expense-editor-foot">
        <div className="sheet-receipt-row">
          <label key={clipTick} className={clipTick ? "icon-btn clip-nod" : "icon-btn"} title="Attach a receipt">
            <Icon name="paperclip" />
            <input
              key={fileKey}
              className="sr-only"
              type="file"
              accept="image/jpeg,image/png,image/webp,application/pdf"
              onChange={(event) => {
                const file = event.target.files?.[0] ?? null;
                setReceiptFile(file);
                if (file) setClipTick((n) => n + 1);
              }}
            />
          </label>
          {editingEntry?.receiptName ? <ReceiptLink kind="investments" id={editingEntry.id} name={editingEntry.receiptName} /> : null}
          {editingEntry?.receiptName ? (
            <button className="text-btn" type="button" onClick={() => void removeReceipt()}>
              Remove
            </button>
          ) : null}
          {receiptFile ? <span className="file-name">{receiptFile.name}</span> : null}
        </div>
        <div className="sheet-actions">
          <Button type="button" onClick={resetForm} disabled={saving}>
            Cancel
          </Button>
          <Button tone="primary" type="submit" disabled={saving}>
            {saving ? "Saving…" : editing ? "Save changes" : "Add investment"}
          </Button>
        </div>
      </div>
    </form>
  );

  return (
    <div className="page invest-page">
      <PageHeader
        title="Investments"
        lede={loading ? "Loading…" : reviewCount ? `${money(total)} · ${reviewCount} to review` : money(total)}
        action={
          <div className="form-actions">
            {returnTo ? (
              <button
                className="icon-btn day-back"
                type="button"
                aria-label="Back to today’s transactions"
                title="Back"
                onClick={() => navigate(returnTo)}
              >
                <Icon name="back" />
              </button>
            ) : null}
            <Button
              tone="primary"
              className="btn-icon"
              onClick={() => beginAdd(phone ? activeColumn?.partnerId ?? undefined : undefined)}
              disabled={adding}
              aria-label="New investment"
              title="New investment"
            >
              <Icon name="plus" />
            </Button>
          </div>
        }
      />
      {error ? <Banner tone="error">{error}</Banner> : null}
      {formError && !sheetOpen ? <Banner tone="error">{formError}</Banner> : null}

      {!loading && entries.length === 0 && !adding ? <p className="empty invest-empty">No investments yet.</p> : null}

      {phone && columns.length > 0 ? (
        <div className="invest-tabs" role="tablist" aria-label="Investors">
          {columns.map((column) => (
            <button
              key={column.key}
              type="button"
              role="tab"
              aria-selected={activeColumn?.key === column.key}
              className={activeColumn?.key === column.key ? "on" : undefined}
              onClick={() => setTabKey(column.key)}
            >
              {column.name}
            </button>
          ))}
        </div>
      ) : null}

      {columns.length > 0 ? (
        <div className={`invest-columns count-${Math.min(columns.length, 2)}`}>
          {(phone && activeColumn ? [activeColumn] : columns).map((column) => {
            const share = total > 0 ? (column.cents / total) * 100 : 0;
            return (
              <section key={column.key} className="invest-column" aria-label={`${column.name} investments`}>
                <header className="invest-column-head">
                  <div>
                    {phone ? null : <h2>{column.name}</h2>}
                    <b>{money(column.cents)}</b>
                    {phone ? null : <span>{share.toFixed(1)}% of capital</span>}
                  </div>
                  {!phone && column.partnerId ? (
                    <Button size="small" onClick={() => beginAdd(column.partnerId!)} disabled={adding || Boolean(editing)}>
                      <Icon name="plus" /> Add
                    </Button>
                  ) : null}
                </header>
                {phone ? null : (
                  <div className="invest-share-track" aria-hidden="true">
                    <i style={{ width: `${share}%` }} />
                  </div>
                )}
                <ul className="invest-list">
                  {column.entries.map((entry) => (
                    <li
                      key={entry.id}
                      id={`entry-${entry.id}`}
                      className={[entry.needsReview ? "needs-review" : "", entry.locked ? "locked" : "", lockPopId === entry.id ? "lock-in" : "", flashId === entry.id ? "focus-flash" : "", editing === entry.id ? "editing" : ""].filter(Boolean).join(" ") || undefined}
                    >
                      {phone ? (
                        <div className="invest-phone-row">
                          <strong>{money(entry.amountCents)}</strong>
                          <span>{formatDateShort(entry.investedOn)}</span>
                          <EntryMenu
                            needsReview={entry.needsReview}
                            log={entry.log}
                            locked={entry.locked}
                            note={entry.note}
                            receiptName={entry.receiptName}
                            receiptKind="investments"
                            receiptId={entry.id}
                            onEdit={entry.locked ? undefined : () => beginEdit(entry)}
                            onLock={entry.locked ? undefined : () => void lockInvestment(entry)}
                            onReview={() => setReviewOpen((id) => (id === entry.id ? null : entry.id))}
                          />
                        </div>
                      ) : (
                        <div className="invest-item">
                          <div className="invest-item-main">
                            <div className="invest-item-top">
                              <strong>{money(entry.amountCents)}</strong>
                              <span className="invest-item-date">
                                {formatDateLong(entry.investedOn)}
                                <HistoryTip entries={entry.log} />
                              </span>
                            </div>
                            {entry.note ? <p>{entry.note}</p> : null}
                            {entry.receiptName ? <ReceiptLink compact kind="investments" id={entry.id} name={entry.receiptName} /> : null}
                          </div>
                          <RowActions
                            locked={entry.locked}
                            pop={lockPopId === entry.id}
                            onLock={entry.locked ? undefined : () => void lockInvestment(entry)}
                            needsReview={entry.needsReview}
                            onReview={() => setReviewOpen((id) => (id === entry.id ? null : entry.id))}
                            onEdit={() => beginEdit(entry)}
                          />
                        </div>
                      )}
                      {reviewOpen === entry.id ? (
                        <ReviewThread
                          needsReview={entry.needsReview}
                          log={entry.log}
                          onSubmit={(note) => addReviewNote(entry, note)}
                          onClear={(note) => clearReview(entry, note)}
                          onClose={() => setReviewOpen(null)}
                        />
                      ) : null}
                    </li>
                  ))}
                </ul>
              </section>
            );
          })}
        </div>
      ) : null}

      <BottomSheet open={sheetOpen} title={editing ? "Edit investment" : "New investment"} onClose={resetForm}>
        {formError ? <Banner tone="error">{formError}</Banner> : null}
        {editor}
      </BottomSheet>
    </div>
  );
}

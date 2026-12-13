import { useEffect, useMemo, useState, type FormEvent } from "react";
import { api, ApiError, upload } from "../api";
import { useAuth } from "../auth";
import { confirmClosedMonth, SaveCancelled } from "../closedMonth";
import { EditActions, RowActions } from "../components/ledger/RowActions";
import { ReviewThread } from "../components/ledger/ReviewThread";
import { HistoryTip } from "../components/ledger/HistoryTip";
import { ReceiptLink } from "../components/ledger/ReceiptLink";
import { Banner, Button, Icon, IndianDateInput, PageHeader, RupeeInput, useTitle } from "../components/ui";
import { formatDate, money, paiseToInput, todayISO } from "../format";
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
  useTitle("Investments · EvLeaf");

  useEffect(() => {
    if (!investorKey && user) setInvestorKey(user.id);
  }, [investorKey, user]);

  const entries = data?.entries ?? [];
  const partners = data?.partners ?? [];
  const closedMonths = data?.closedMonths ?? [];
  const reviewCount = entries.filter((entry) => entry.needsReview).length;
  const total = entries.reduce((sum, entry) => sum + entry.amountCents, 0);
  const columns = useMemo(() => buildColumns(partners, entries), [partners, entries]);
  const editingEntry = entries.find((entry) => entry.id === editing);
  const flashId = useFocusEntry(Boolean(data), (id) => entries.some((entry) => entry.id === id));

  function resetForm() {
    setEditing(null);
    setAdding(false);
    setAmount("");
    setNote("");
    setInvestorName("");
    setInvestorKey(user?.id ?? "");
    setInvestedOn(todayISO());
    setReceiptFile(null);
    setFileKey((key) => key + 1);
  }

  function beginAdd(partnerId?: string) {
    resetForm();
    if (partnerId) setInvestorKey(partnerId);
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
      setFormError(err instanceof ApiError ? err.message : "Could not lock that investment.");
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
          setFormError(err instanceof ApiError ? `Saved, but the receipt did not upload. ${err.message}` : "Saved, but the receipt did not upload.");
          await reload();
          return;
        }
      }
      resetForm();
      await reload();
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : "Could not save that investment.");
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
      setFormError(err instanceof ApiError ? err.message : "Could not remove that receipt.");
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
    <form className="invest-editor" onSubmit={(event) => void onSubmit(event)}>
      <IndianDateInput required label="Date" value={investedOn} onChange={setInvestedOn} />
      <select required aria-label="Who invested" value={investorKey} onChange={(event) => setInvestorKey(event.target.value)}>
        <option value="" disabled>
          Who invested
        </option>
        {partners.map((partner) => (
          <option key={partner.id} value={partner.id}>
            {partner.name}
          </option>
        ))}
        <option value="other">Someone else</option>
      </select>
      {investorKey === "other" ? (
        <input required minLength={2} maxLength={80} aria-label="Investor name" placeholder="Name" value={investorName} onChange={(event) => setInvestorName(event.target.value)} />
      ) : null}
      <input className="grow" aria-label="Note" placeholder="Note" maxLength={400} value={note} onChange={(event) => setNote(event.target.value)} />
      <RupeeInput required value={amount} onChange={setAmount} />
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
      <EditActions saving={saving} onCancel={resetForm} />
    </form>
  );

  return (
    <div className="page invest-page">
      <PageHeader
        title="Investments"
        lede={loading ? "Loading…" : reviewCount ? `${money(total)} · ${reviewCount} to review` : money(total)}
        action={
          <Button tone="primary" onClick={() => beginAdd()} disabled={adding}>
            <Icon name="plus" /> New investment
          </Button>
        }
      />
      {error ? <Banner tone="error">{error}</Banner> : null}
      {formError ? <Banner tone="error">{formError}</Banner> : null}
      {adding ? <div className="editor-band invest-editor-band">{editor}</div> : null}

      {!loading && entries.length === 0 && !adding ? <p className="empty invest-empty">No investments yet.</p> : null}

      {columns.length > 0 ? (
        <div className={`invest-columns count-${Math.min(columns.length, 2)}`}>
          {columns.map((column) => {
            const share = total > 0 ? (column.cents / total) * 100 : 0;
            return (
              <section key={column.key} className="invest-column" aria-label={`${column.name} investments`}>
                <header className="invest-column-head">
                  <div>
                    <h2>{column.name}</h2>
                    <b>{money(column.cents)}</b>
                    <span>{share.toFixed(1)}% of capital</span>
                  </div>
                  {column.partnerId ? (
                    <Button size="small" onClick={() => beginAdd(column.partnerId!)} disabled={adding || Boolean(editing)}>
                      <Icon name="plus" /> Add
                    </Button>
                  ) : null}
                </header>
                <div className="invest-share-track" aria-hidden="true">
                  <i style={{ width: `${share}%` }} />
                </div>
                <ul className="invest-list">
                  {column.entries.map((entry) =>
                    editing === entry.id ? (
                      <li key={entry.id} className="editor-band">
                        {editor}
                      </li>
                    ) : (
                      <li
                        key={entry.id}
                        id={`entry-${entry.id}`}
                        className={[entry.needsReview ? "needs-review" : "", entry.locked ? "locked" : "", lockPopId === entry.id ? "lock-in" : "", flashId === entry.id ? "focus-flash" : ""].filter(Boolean).join(" ") || undefined}
                      >
                        <div className="invest-item">
                          <div className="invest-item-main">
                            <div className="invest-item-top">
                              <strong>{money(entry.amountCents)}</strong>
                              <span className="invest-item-date">
                                {formatDate(entry.investedOn)}
                                {entry.locked ? <span className={lockPopId === entry.id ? "locked-mark lock-pop" : "locked-mark"}>Locked</span> : null}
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
                    ),
                  )}
                </ul>
              </section>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}

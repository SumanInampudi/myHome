import { Fragment, useEffect, useMemo, useState, type FormEvent } from "react";
import { api, ApiError, upload } from "../api";
import { useAuth } from "../auth";
import { confirmClosedMonth, SaveCancelled } from "../closedMonth";
import { DayTotal, groupByDay } from "../components/ledger/DayTotal";
import { LedgerFind } from "../components/ledger/LedgerFind";
import { EditActions, RowActions } from "../components/ledger/RowActions";
import { ReviewThread } from "../components/ledger/ReviewThread";
import { HistoryTip } from "../components/ledger/HistoryTip";
import { ReceiptLink } from "../components/ledger/ReceiptLink";
import { Banner, Button, Field, Icon, IndianDateInput, PageHeader, useTitle } from "../components/ui";
import { formatDate, matchesLedgerSearch, money, paiseToInput, todayISO } from "../format";
import type { Investment, Partner } from "../types";
import { useLoad } from "../useLoad";

type InvestmentPage = { entries: Investment[]; partners: Partner[]; closedMonths: string[] };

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
  const [reviewOnly, setReviewOnly] = useState(false);
  const [query, setQuery] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [reviewOpen, setReviewOpen] = useState<string | null>(null);
  useTitle("Investments · EvLeaf");

  useEffect(() => {
    if (!investorKey && user) setInvestorKey(user.id);
  }, [investorKey, user]);

  const entries = data?.entries ?? [];
  const reviewCount = entries.filter((entry) => entry.needsReview).length;
  const filtersOn = reviewOnly || query.trim() !== "" || from !== "" || to !== "";
  const closedMonths = data?.closedMonths ?? [];
  const visible = useMemo(() => {
    return entries.filter((entry) => {
      if (reviewOnly && !entry.needsReview) return false;
      if (from && entry.investedOn < from) return false;
      if (to && entry.investedOn > to) return false;
      if (!matchesLedgerSearch(query, `${entry.note} ${entry.investorName}`, entry.amountCents)) return false;
      return true;
    });
  }, [entries, reviewOnly, from, to, query]);
  const total = entries.reduce((sum, entry) => sum + entry.amountCents, 0);
  const visibleTotal = visible.reduce((sum, entry) => sum + entry.amountCents, 0);
  const byInvestor = useMemo(() => {
    const totals = new Map<string, { name: string; cents: number }>();
    for (const entry of visible) {
      const current = totals.get(entry.investorName) ?? { name: entry.investorName, cents: 0 };
      current.cents += entry.amountCents;
      totals.set(entry.investorName, current);
    }
    return [...totals.values()].sort((left, right) => right.cents - left.cents || left.name.localeCompare(right.name));
  }, [visible]);
  const editingEntry = entries.find((entry) => entry.id === editing);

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

  function beginAdd() {
    resetForm();
    setAdding(true);
  }

  function beginEdit(entry: Investment) {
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
    <form className="inline-form" onSubmit={(event) => void onSubmit(event)}>
      <IndianDateInput required label="Date" value={investedOn} onChange={setInvestedOn} />
      <select required aria-label="Who invested" value={investorKey} onChange={(event) => setInvestorKey(event.target.value)}>
        <option value="" disabled>
          Who invested
        </option>
        {data?.partners.map((partner) => (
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
      <input className="money" inputMode="decimal" required aria-label="Amount in rupees" placeholder="0.00" value={amount} onChange={(event) => setAmount(event.target.value)} />
      <label className="icon-btn" title="Attach a receipt">
        <Icon name="paperclip" />
        <input key={fileKey} className="sr-only" type="file" accept="image/jpeg,image/png,image/webp,application/pdf" onChange={(event) => setReceiptFile(event.target.files?.[0] ?? null)} />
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
    <div className="page">
      <PageHeader
        title="Investments"
        lede={loading ? "Loading…" : `${entries.length} ${entries.length === 1 ? "entry" : "entries"} · ${money(total)}${reviewCount ? ` · ${reviewCount} to review` : ""}`}
        action={
          <div className="form-actions">
            <Button tone="primary" onClick={beginAdd} disabled={adding}>
              <Icon name="plus" /> New investment
            </Button>
          </div>
        }
      />
      {error ? <Banner tone="error">{error}</Banner> : null}
      {formError ? <Banner tone="error">{formError}</Banner> : null}
      {entries.length > 0 ? (
        <LedgerFind active={filtersOn} onClear={() => { setQuery(""); setFrom(""); setTo(""); setReviewOnly(false); }}>
          <Field label="Search">
            <input aria-label="Search investments" placeholder="Note, investor, or amount" value={query} onChange={(event) => setQuery(event.target.value)} />
          </Field>
          <Field label="From">
            <IndianDateInput label="From date" value={from} onChange={setFrom} />
          </Field>
          <Field label="To">
            <IndianDateInput label="To date" value={to} onChange={setTo} />
          </Field>
          <Button pressed={reviewOnly} onClick={() => setReviewOnly((value) => !value)}>
            <Icon name="flag" /> Needs review{reviewCount ? ` · ${reviewCount}` : ""}
          </Button>
        </LedgerFind>
      ) : null}
      {byInvestor.length > 0 ? (
        <ul className="type-totals investor-totals" aria-label="Investment by person">
          {byInvestor.map((row) => (
            <li key={row.name}>
              <span className="investor-chip">
                <span>{row.name}</span>
                <b>{money(row.cents)}</b>
                {visibleTotal > 0 ? <i style={{ width: `${(row.cents / visibleTotal) * 100}%` }} aria-hidden="true" /> : null}
              </span>
            </li>
          ))}
        </ul>
      ) : null}
      {filtersOn && entries.length > 0 ? (
        <p className="filter-count">
          {visible.length} of {entries.length} · {money(visibleTotal)}
        </p>
      ) : null}
      <div className="table-card panel compact-card">
        {adding ? <div className="editor-band">{editor}</div> : null}
        {!loading && entries.length === 0 && !adding ? <p className="empty">No investments yet. Use New investment to record who put money in.</p> : null}
        {!loading && entries.length > 0 && visible.length === 0 ? <p className="empty">No investments match these filters.</p> : null}
        {visible.length > 0 ? (
          <table className="ledger compact">
            <thead>
              <tr>
                <th>Date</th>
                <th>Investor</th>
                <th>Note</th>
                <th>Receipt</th>
                <th className="amount">Amount</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {groupByDay(visible, (entry) => entry.investedOn).flatMap((group) => [
                ...group.entries.map((entry) =>
                  editing === entry.id ? (
                    <tr key={entry.id} className="editor-row">
                      <td colSpan={6}>{editor}</td>
                    </tr>
                  ) : (
                    <Fragment key={entry.id}>
                    <tr className={entry.needsReview ? "needs-review" : undefined}>
                      <td data-label="Date">
                        <span className="with-log">
                          {formatDate(entry.investedOn)}
                          <HistoryTip entries={entry.log} />
                        </span>
                      </td>
                      <td data-label="Investor">
                        {entry.investorName}
                        {entry.investorUserId ? null : <span className="note">Outside</span>}
                      </td>
                      <td data-label="Note">{entry.note || "—"}</td>
                      <td data-label="Receipt">{entry.receiptName ? <ReceiptLink compact kind="investments" id={entry.id} name={entry.receiptName} /> : "—"}</td>
                      <td className="amount" data-label="Amount">
                        {money(entry.amountCents)}
                      </td>
                      <td className="actions" data-label="">
                        <RowActions needsReview={entry.needsReview} onReview={() => setReviewOpen((id) => (id === entry.id ? null : entry.id))} onEdit={() => beginEdit(entry)} />
                      </td>
                    </tr>
                    {reviewOpen === entry.id ? (
                      <tr className="review-row">
                        <td colSpan={6}>
                          <ReviewThread
                            needsReview={entry.needsReview}
                            log={entry.log}
                            onSubmit={(note) => addReviewNote(entry, note)}
                            onClear={(note) => clearReview(entry, note)}
                            onClose={() => setReviewOpen(null)}
                          />
                        </td>
                      </tr>
                    ) : null}
                    </Fragment>
                  ),
                ),
                <DayTotal key={`day-${group.day}`} day={group.day} count={group.entries.length} totalCents={group.totalCents} span={4} />,
              ])}
            </tbody>
          </table>
        ) : null}
      </div>
    </div>
  );
}

import { Fragment, useEffect, useMemo, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { api, ApiError } from "../api";
import { confirmClosedMonth, SaveCancelled } from "../closedMonth";
import { DayTotal, groupByDay } from "../components/ledger/DayTotal";
import { LedgerFind } from "../components/ledger/LedgerFind";
import { EditActions, RowActions } from "../components/ledger/RowActions";
import { ReviewThread } from "../components/ledger/ReviewThread";
import { HistoryTip } from "../components/ledger/HistoryTip";
import { Banner, Button, Field, Icon, IndianDateInput, PageHeader, useTitle } from "../components/ui";
import { formatDate, matchesLedgerSearch, money, paiseToInput, todayISO } from "../format";
import type { NamedOption, Revenue as RevenueEntry } from "../types";
import { useLoad } from "../useLoad";

type RevenuePage = { entries: RevenueEntry[]; components: NamedOption[]; closedMonths: string[] };

export function Revenue() {
  const { data, error, loading, reload } = useLoad(() => api<RevenuePage>("/api/revenues"));
  const [amount, setAmount] = useState("");
  const [receivedOn, setReceivedOn] = useState(todayISO);
  const [note, setNote] = useState("");
  const [componentId, setComponentId] = useState("");
  const [editing, setEditing] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [formError, setFormError] = useState("");
  const [saving, setSaving] = useState(false);
  const [reviewOnly, setReviewOnly] = useState(false);
  const [query, setQuery] = useState("");
  const [componentFilter, setComponentFilter] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [reviewOpen, setReviewOpen] = useState<string | null>(null);
  useTitle("Revenue · EvLeaf");

  useEffect(() => {
    if (!data) return;
    if (!data.components.some((component) => component.id === componentId)) {
      setComponentId(data.components[0]?.id ?? "");
    }
  }, [data, componentId]);

  const entries = data?.entries ?? [];
  const reviewCount = entries.filter((entry) => entry.needsReview).length;
  const filtersOn = reviewOnly || query.trim() !== "" || componentFilter !== "" || from !== "" || to !== "";
  const closedMonths = data?.closedMonths ?? [];
  const visible = useMemo(() => {
    return entries.filter((entry) => {
      if (reviewOnly && !entry.needsReview) return false;
      if (componentFilter && entry.componentId !== componentFilter) return false;
      if (from && entry.receivedOn < from) return false;
      if (to && entry.receivedOn > to) return false;
      if (!matchesLedgerSearch(query, `${entry.note} ${entry.componentName}`, entry.amountCents)) return false;
      return true;
    });
  }, [entries, reviewOnly, componentFilter, from, to, query]);
  const total = entries.reduce((sum, entry) => sum + entry.amountCents, 0);

  function resetForm() {
    setEditing(null);
    setAdding(false);
    setAmount("");
    setNote("");
    setReceivedOn(todayISO());
  }

  function beginAdd() {
    resetForm();
    setAdding(true);
    setComponentId(data?.components[0]?.id ?? "");
  }

  function beginEdit(entry: RevenueEntry) {
    setAdding(false);
    setEditing(entry.id);
    setAmount(paiseToInput(entry.amountCents));
    setReceivedOn(entry.receivedOn);
    setNote(entry.note);
    setComponentId(entry.componentId);
    setFormError("");
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    const editingId = editing;
    if (editingId) {
      const previous = entries.find((entry) => entry.id === editingId);
      if (!confirmClosedMonth([receivedOn, previous?.receivedOn ?? ""], closedMonths)) return;
    }
    setFormError("");
    setSaving(true);
    try {
      await api(editingId ? `/api/revenues/${editingId}` : "/api/revenues", {
        method: editingId ? "PATCH" : "POST",
        body: JSON.stringify({ amount, receivedOn, note, componentId }),
      });
      resetForm();
      await reload();
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : "Could not save that revenue.");
    } finally {
      setSaving(false);
    }
  }

  async function addReviewNote(entry: RevenueEntry, note: string) {
    if (!confirmClosedMonth([entry.receivedOn], closedMonths)) throw new SaveCancelled();
    await api(`/api/revenues/${entry.id}/review-notes`, { method: "POST", body: JSON.stringify({ note }) });
    await reload();
  }

  async function clearReview(entry: RevenueEntry, note: string) {
    if (!confirmClosedMonth([entry.receivedOn], closedMonths)) throw new SaveCancelled();
    await api(`/api/revenues/${entry.id}/review`, {
      method: "PATCH",
      body: JSON.stringify({ needsReview: false, note }),
    });
    await reload();
  }

  const editor = (
    <form className="inline-form" onSubmit={(event) => void onSubmit(event)}>
      <IndianDateInput required label="Date" value={receivedOn} onChange={setReceivedOn} />
      <select required aria-label="Component" value={componentId} onChange={(event) => setComponentId(event.target.value)}>
        {data?.components.map((component) => (
          <option key={component.id} value={component.id}>
            {component.name}
          </option>
        ))}
      </select>
      <input className="grow" aria-label="Note" placeholder="Note" maxLength={400} value={note} onChange={(event) => setNote(event.target.value)} />
      <input className="money" inputMode="decimal" required aria-label="Amount in rupees" placeholder="0.00" value={amount} onChange={(event) => setAmount(event.target.value)} />
      <EditActions saving={saving} onCancel={resetForm} />
    </form>
  );

  return (
    <div className="page">
      <PageHeader
        title="Revenue"
        lede={loading ? "Loading…" : `${entries.length} ${entries.length === 1 ? "entry" : "entries"} · ${money(total)}${reviewCount ? ` · ${reviewCount} to review` : ""}`}
        action={
          <div className="form-actions">
            <Link className="btn ghost" to="/books/revenue-components">
              Components
            </Link>
            <Button tone="primary" onClick={beginAdd} disabled={adding}>
              <Icon name="plus" /> New revenue
            </Button>
          </div>
        }
      />
      {error ? <Banner tone="error">{error}</Banner> : null}
      {formError ? <Banner tone="error">{formError}</Banner> : null}
      {entries.length > 0 ? (
        <LedgerFind active={filtersOn} onClear={() => { setQuery(""); setComponentFilter(""); setFrom(""); setTo(""); setReviewOnly(false); }}>
          <Field label="Search">
            <input aria-label="Search revenue" placeholder="Note, component, or amount" value={query} onChange={(event) => setQuery(event.target.value)} />
          </Field>
          <Field label="Component">
            <select aria-label="Filter by component" value={componentFilter} onChange={(event) => setComponentFilter(event.target.value)}>
              <option value="">All components</option>
              {data?.components.map((component) => (
                <option key={component.id} value={component.id}>
                  {component.name}
                </option>
              ))}
            </select>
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
      <div className="table-card panel compact-card">
        {adding ? <div className="editor-band">{editor}</div> : null}
        {!loading && entries.length === 0 && !adding ? <p className="empty">No revenue yet. Use New revenue to record what came in.</p> : null}
        {!loading && entries.length > 0 && visible.length === 0 ? <p className="empty">No revenue matches these filters.</p> : null}
        {visible.length > 0 ? (
          <table className="ledger compact">
            <thead>
              <tr>
                <th>Date</th>
                <th>Component</th>
                <th>Note</th>
                <th className="amount">Amount</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {groupByDay(visible, (entry) => entry.receivedOn).flatMap((group) => [
                ...group.entries.map((entry) =>
                  editing === entry.id ? (
                    <tr key={entry.id} className="editor-row">
                      <td colSpan={5}>{editor}</td>
                    </tr>
                  ) : (
                    <Fragment key={entry.id}>
                    <tr className={entry.needsReview ? "needs-review" : undefined}>
                      <td data-label="Date">
                        <span className="with-log">
                          {formatDate(entry.receivedOn)}
                          <HistoryTip entries={entry.log} />
                        </span>
                      </td>
                      <td data-label="Component">{entry.componentName}</td>
                      <td data-label="Note">{entry.note || "—"}</td>
                      <td className="amount" data-label="Amount">
                        {money(entry.amountCents)}
                      </td>
                      <td className="actions" data-label="">
                        <RowActions needsReview={entry.needsReview} onReview={() => setReviewOpen((id) => (id === entry.id ? null : entry.id))} onEdit={() => beginEdit(entry)} />
                      </td>
                    </tr>
                    {reviewOpen === entry.id ? (
                      <tr className="review-row">
                        <td colSpan={5}>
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
                <DayTotal key={`day-${group.day}`} day={group.day} count={group.entries.length} totalCents={group.totalCents} span={3} />,
              ])}
            </tbody>
          </table>
        ) : null}
      </div>
    </div>
  );
}

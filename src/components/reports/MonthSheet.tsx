import { PersonName } from "../Avatar";
import { useState } from "react";
import { Link } from "react-router-dom";
import { api, errorMessage } from "../../api";
import { addMonths, formatDateLong, formatMonthLong, money, todayISO } from "../../format";
import { useLoad } from "../../useLoad";
import { Banner, Button, Skeleton } from "../ui";
import { CategoryLabel } from "../NamedLabel";

type Flagged = {
  kind: "expense" | "investment" | "revenue";
  id: string;
  date: string;
  label: string;
  amountCents: number;
  note: string;
};

type Sheet = {
  month: string;
  cameInCents: number;
  wentOutCents: number;
  keptCents: number;
  byCategory: { name: string; totalCents: number }[];
  investors: { name: string; totalCents: number }[];
  flagged: Flagged[];
  isClosed: boolean;
};

const kindPage = {
  expense: "/books/expenses",
  investment: "/books/investments",
  revenue: "/books/revenue",
} as const;

const kindLabel = {
  expense: "Expense",
  investment: "Investment",
  revenue: "Revenue",
} as const;

export function MonthSheet() {
  const [month, setMonth] = useState(() => todayISO().slice(0, 7));
  const [saving, setSaving] = useState(false);
  const [actionError, setActionError] = useState("");
  const { data, error, loading, reload } = useLoad(() => api<Sheet>(`/api/month-sheet?month=${month}`), month);
  const ready = data?.month === month ? data : null;

  async function setClosed(isClosed: boolean) {
    setSaving(true);
    setActionError("");
    try {
      await api(`/api/month-closes/${month}`, { method: "PUT", body: JSON.stringify({ isClosed }) });
      await reload();
    } catch (err) {
      setActionError(errorMessage(err, "Could not update that month."));
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="panel month-sheet" id="month-sheet">
      <p className="print-only">My Pocket</p>
      <div className="panel-head">
        <h2>
          Month sheet
          <span className="month-sheet-name">{formatMonthLong(month)}</span>
          {ready?.isClosed ? <span className="closed-mark">Closed</span> : null}
        </h2>
        <div className="form-actions no-print">
          <Button size="small" onClick={() => setMonth((value) => addMonths(value, -1))} disabled={saving}>
            Previous
          </Button>
          <Button size="small" onClick={() => setMonth((value) => addMonths(value, 1))} disabled={saving}>
            Next
          </Button>
          <Button size="small" onClick={() => void setClosed(!(ready?.isClosed ?? false))} disabled={saving || !ready || loading}>
            {ready?.isClosed ? "Reopen" : "Close"}
          </Button>
          <Button size="small" onClick={() => window.print()}>
            Print
          </Button>
        </div>
      </div>
      {actionError ? <Banner tone="error">{actionError}</Banner> : null}
      {error ? (
        <>
          <Banner tone="error">{error}</Banner>
          <Button onClick={() => void reload()}>Try again</Button>
        </>
      ) : null}
      {!ready && !error ? <Skeleton label="Loading the month…" /> : null}
      {ready ? (
        <>
          <div className="ceo-numbers">
            <div>
              <span>Came in</span>
              <strong className="in">{money(ready.cameInCents)}</strong>
            </div>
            <div>
              <span>Went out</span>
              <strong>{money(ready.wentOutCents)}</strong>
            </div>
            <div>
              <span>Kept</span>
              <strong className={ready.keptCents < 0 ? "down" : "in"}>{money(ready.keptCents)}</strong>
            </div>
          </div>
          <div className="report-split">
            <div>
              <h3>Expense types</h3>
              {ready.byCategory.length === 0 ? (
                <p className="empty">No expenses this month.</p>
              ) : (
                ready.byCategory.map((row) => (
                  <div className="sheet-line" key={row.name}>
                    <CategoryLabel name={row.name} />
                    <b>{money(row.totalCents)}</b>
                  </div>
                ))
              )}
            </div>
            <div>
              <h3>Who invested</h3>
              {ready.investors.length === 0 ? (
                <p className="empty">Nobody invested this month.</p>
              ) : (
                ready.investors.map((row) => (
                  <div className="sheet-line" key={row.name}>
                    <span><PersonName name={row.name} /></span>
                    <b>{money(row.totalCents)}</b>
                  </div>
                ))
              )}
            </div>
          </div>
          <h3>Still flagged</h3>
          {ready.flagged.length === 0 ? (
            <p className="quiet">Nothing is still flagged.</p>
          ) : (
            <div>
              {ready.flagged.map((item) => (
                <Link className="sheet-line" key={`${item.kind}-${item.id}`} to={kindPage[item.kind]} title={item.note || undefined}>
                  <span>
                    {kindLabel[item.kind]} · {item.kind === "expense" ? <CategoryLabel name={item.label} /> : item.kind === "investment" ? <PersonName name={item.label} /> : item.label} · {formatDateLong(item.date)}
                  </span>
                  <b>{money(item.amountCents)}</b>
                </Link>
              ))}
            </div>
          )}
        </>
      ) : null}
    </section>
  );
}

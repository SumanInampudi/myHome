import { useState } from "react";
import { Link } from "react-router-dom";
import { api, errorMessage } from "../../api";
import { addMonths, formatDateLong, formatMonthLong, money, todayISO } from "../../format";
import { useLoad } from "../../useLoad";
import { askConfirm } from "../../confirm";
import { Banner, Button, Icon } from "../ui";
import { CategoryLabel } from "../NamedLabel";
import { PersonName } from "../Avatar";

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
  funds: { name: string; totalCents: number }[];
  flagged: Flagged[];
  isClosed: boolean;
  open: { unlocked: number; missingReceipts: number; reviews: number };
};

const kindPage = {
  expense: "/books/expenses",
  investment: "/books/investments",
  revenue: "/books/revenue",
} as const;

const kindLabel = {
  expense: "Expense",
  investment: "Investment",
  revenue: "Income",
} as const;

export function MonthSheet() {
  const [month, setMonth] = useState(() => todayISO().slice(0, 7));
  const [saving, setSaving] = useState(false);
  const [actionError, setActionError] = useState("");
  const { data, error, loading, reload } = useLoad(() => api<Sheet>(`/api/month-sheet?month=${month}`), month);
  const ready = data?.month === month ? data : null;
  const thisMonth = todayISO().slice(0, 7);

  function printSheet() {
    document.body.classList.add("print-month-sheet");
    const done = () => {
      document.body.classList.remove("print-month-sheet");
      window.removeEventListener("afterprint", done);
    };
    window.addEventListener("afterprint", done);
    window.print();
  }

  async function setClosed(isClosed: boolean) {
    if (isClosed && ready) {
      const open = ready.open ?? { unlocked: 0, missingReceipts: 0, reviews: ready.flagged.length };
      const parts = [
        open.unlocked ? `${open.unlocked} unlocked ${open.unlocked === 1 ? "entry" : "entries"}` : "",
        open.missingReceipts ? `${open.missingReceipts} ${open.missingReceipts === 1 ? "expense" : "expenses"} missing ${open.missingReceipts === 1 ? "a receipt" : "receipts"}` : "",
        open.reviews ? `${open.reviews} ${open.reviews === 1 ? "review" : "reviews"} waiting` : "",
      ].filter(Boolean);
      if (parts.length) {
        const listed = parts.length === 1 ? parts[0] : `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}`;
        const ok = await askConfirm({
          title: "Still open",
          message: `${listed} in ${formatMonthLong(month)}. Close anyway?`,
          confirmLabel: "Close anyway",
          cancelLabel: "See them",
        });
        if (!ok) {
          document.getElementById("month-open")?.scrollIntoView({ block: "start", behavior: "smooth" });
          return;
        }
      }
    }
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
            <Icon name="prev" /> Previous
          </Button>
          <Button size="small" onClick={() => setMonth((value) => addMonths(value, 1))} disabled={saving || month >= thisMonth}>
            Next <Icon name="next" />
          </Button>
          <Button size="small" onClick={() => void setClosed(!(ready?.isClosed ?? false))} disabled={saving || !ready || loading}>
            <Icon name={ready?.isClosed ? "unlock" : "lock"} />
            {ready?.isClosed ? "Reopen" : "Close"}
          </Button>
          <Button size="small" onClick={printSheet}>
            <Icon name="print" /> Print
          </Button>
        </div>
      </div>
      {actionError ? <Banner tone="error">{actionError}</Banner> : null}
      {error ? (
        <>
          <Banner tone="error">{error}</Banner>
          <Button onClick={() => void reload()}><Icon name="refresh" /> Try again</Button>
        </>
      ) : null}
      {!ready && !error ? <p className="empty">Loading the month…</p> : null}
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
              <h3>Funds bought</h3>
              {(ready.funds ?? []).length === 0 ? (
                <p className="empty">No fund purchases this month.</p>
              ) : (
                (ready.funds ?? []).map((row) => (
                  <div className="sheet-line" key={row.name}>
                    <span>{row.name}</span>
                    <b>{money(row.totalCents)}</b>
                  </div>
                ))
              )}
            </div>
          </div>
          <h3 id="month-open">Still open</h3>
          {(() => {
            const open = ready.open ?? { unlocked: 0, missingReceipts: 0, reviews: ready.flagged.length };
            const rows = [
              open.unlocked ? { to: "/books/expenses", title: `${open.unlocked} unlocked ${open.unlocked === 1 ? "entry" : "entries"}`, note: "Lock them when they are final" } : null,
              open.missingReceipts ? { to: "/books/receipts", title: `${open.missingReceipts} ${open.missingReceipts === 1 ? "expense" : "expenses"} missing ${open.missingReceipts === 1 ? "a receipt" : "receipts"}`, note: "Larger payments" } : null,
              open.reviews ? { to: "/books/review", title: `${open.reviews} ${open.reviews === 1 ? "review" : "reviews"} waiting`, note: "Clear them before closing" } : null,
            ].filter((row) => row !== null);
            if (!rows.length) return <p className="quiet">Nothing is still open.</p>;
            return rows.map((row) => (
              <Link className="sheet-line" key={row.to} to={row.to}>
                <span>
                  {row.title}
                  <small> · {row.note}</small>
                </span>
              </Link>
            ));
          })()}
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

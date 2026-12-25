import { useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../api";
import { Banner, Button, PageHeader, useTitle } from "../components/ui";
import { CategoryLabel } from "../components/NamedLabel";
import { entryHref } from "../entryLinks";
import { addMonths, formatDateLong, formatMonthLong, money, todayISO } from "../format";
import { useLoad } from "../useLoad";

type Tile = {
  kind: "expense" | "investment";
  id: string;
  amountCents: number;
  date: string;
  label: string;
  note: string;
  receiptName: string | null;
  receiptType: string | null;
};

type Wall = { month: string; months: string[]; tiles: Tile[] };
type Show = "all" | "expense" | "investment" | "missing";

export function Receipts() {
  const [month, setMonth] = useState(() => todayISO().slice(0, 7));
  const [show, setShow] = useState<Show>("all");
  const { data, error, loading } = useLoad(() => api<Wall>(`/api/receipt-wall?month=${month}`), month);
  useTitle("Receipts · My Pocket");

  const tiles = (data?.tiles ?? []).filter((tile) => {
    if (show === "missing") return !tile.receiptName;
    if (show === "all") return true;
    return tile.kind === show;
  });
  const withReceipt = (data?.tiles ?? []).filter((tile) => tile.receiptName).length;
  const months = [...new Set([month, ...(data?.months ?? [])])].sort().reverse();

  return (
    <div className="page">
      <PageHeader
        title="Receipt wall"
        lede={data ? `${formatMonthLong(data.month)} · ${withReceipt} of ${data.tiles.length} entries have a receipt` : "Every receipt for the month in one place."}
        action={
          <div className="form-actions month-pick">
            <Button size="small" onClick={() => setMonth((value) => addMonths(value, -1))} aria-label="Previous month">
              ‹
            </Button>
            <select aria-label="Month" value={month} onChange={(event) => setMonth(event.target.value)}>
              {months.map((value) => (
                <option key={value} value={value}>
                  {formatMonthLong(value)}
                </option>
              ))}
            </select>
            <Button size="small" onClick={() => setMonth((value) => addMonths(value, 1))} aria-label="Next month">
              ›
            </Button>
          </div>
        }
      />
      {error ? <Banner tone="error">{error}</Banner> : null}
      <div className="window-chips wall-filter" role="group" aria-label="Show">
        {(
          [
            ["all", "All"],
            ["expense", "Expenses"],
            ["investment", "Investments"],
            ["missing", "Missing receipt"],
          ] as const
        ).map(([id, label]) => (
          <Button key={id} size="small" pressed={show === id} onClick={() => setShow(id)}>
            {label}
          </Button>
        ))}
      </div>
      {loading && !data ? <p className="empty">Loading receipts…</p> : null}
      {data && tiles.length === 0 ? <p className="empty">Nothing to show for {formatMonthLong(month)}.</p> : null}
      <ul className="receipt-wall">
        {tiles.map((tile) => {
          const src = `/api/${tile.kind === "expense" ? "expenses" : "investments"}/${tile.id}/receipt`;
          const image = tile.receiptType?.startsWith("image/");
          return (
            <li key={`${tile.kind}-${tile.id}`}>
              <Link to={entryHref(tile.kind, tile.id)} className={tile.receiptName ? "wall-tile" : "wall-tile missing"} title={tile.note || tile.label}>
                <span className="wall-face">
                  {tile.receiptName && image ? <img src={src} alt={`Receipt ${tile.receiptName}`} loading="lazy" /> : null}
                  {tile.receiptName && !image ? (
                    <span className="wall-file">
                      <b>PDF</b>
                      <small>{tile.receiptName}</small>
                    </span>
                  ) : null}
                  {!tile.receiptName ? <span className="wall-file">No receipt</span> : null}
                </span>
                <span className="wall-meta">
                  <b>{money(tile.amountCents)}</b>
                  <span>
                    {tile.kind === "investment" ? "Investment · " : ""}
                    {tile.kind === "expense" ? <CategoryLabel name={tile.label} /> : tile.label}
                  </span>
                  <small>{formatDateLong(tile.date)}</small>
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

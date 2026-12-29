import { PersonName } from "../components/Avatar";
import { useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../api";
import { ReceiptGallery } from "../components/ledger/ReceiptSet";
import { DetailList, PeekList, PeekRow } from "../components/PeekList";
import { Banner, BottomSheet, Button, Icon, PageHeader, useTitle, Skeleton } from "../components/ui";
import { CategoryLabel } from "../components/NamedLabel";
import { entryHref } from "../entryLinks";
import { addMonths, formatDateLong, formatMonthLong, money, todayISO } from "../format";
import { isImageReceipt, receiptCountLabel, receiptUrl, type ReceiptBook } from "../receipts";
import type { Receipt } from "../types";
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
  receipts: Receipt[];
};

type Wall = { month: string; months: string[]; tiles: Tile[] };
type Show = "all" | "expense" | "investment" | "missing";

function bookOf(tile: Tile): ReceiptBook {
  return tile.kind === "expense" ? "expenses" : "investments";
}

export function Receipts() {
  const [month, setMonth] = useState(() => todayISO().slice(0, 7));
  const [show, setShow] = useState<Show>("all");
  const [openKey, setOpenKey] = useState<string | null>(null);
  const { data, error, loading } = useLoad(() => api<Wall>(`/api/receipt-wall?month=${month}`), month);
  useTitle("Receipts · My Pocket");

  const tiles = (data?.tiles ?? []).filter((tile) => {
    if (show === "missing") return !tile.receiptName;
    if (show === "all") return true;
    return tile.kind === show;
  });
  const withReceipt = (data?.tiles ?? []).filter((tile) => tile.receiptName).length;
  const months = [...new Set([month, ...(data?.months ?? [])])].sort().reverse();
  const detail = tiles.find((tile) => `${tile.kind}-${tile.id}` === openKey) ?? null;

  return (
    <div className="page">
      <PageHeader
        back="/books"
        title="Receipt wall"
        lede={data ? `${formatMonthLong(data.month)} · ${withReceipt} of ${data.tiles.length} entries have a receipt` : "Every receipt for the month in one place."}
        action={
          <div className="form-actions month-pick">
            <Button size="small" onClick={() => setMonth((value) => addMonths(value, -1))} aria-label="Previous month">
              <Icon name="prev" />
            </Button>
            <select aria-label="Month" value={month} onChange={(event) => setMonth(event.target.value)}>
              {months.map((value) => (
                <option key={value} value={value}>
                  {formatMonthLong(value)}
                </option>
              ))}
            </select>
            <Button size="small" onClick={() => setMonth((value) => addMonths(value, 1))} aria-label="Next month">
              <Icon name="next" />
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
      {loading && !data ? <Skeleton label="Loading receipts…" /> : null}
      {data && tiles.length === 0 ? <p className="empty">Nothing to show for {formatMonthLong(month)}.</p> : null}
      {tiles.length > 0 ? (
        <PeekList>
          {tiles.map((tile) => {
            const thumb = tile.receipts.find(isImageReceipt);
            return (
              <PeekRow
                key={`${tile.kind}-${tile.id}`}
                title={tile.kind === "expense" ? <CategoryLabel name={tile.label} /> : <PersonName name={tile.label} />}
                meta={tile.receipts.length > 1 ? `${receiptCountLabel(tile.receipts.length)} · ${tile.receipts.map((receipt) => receipt.name).join(", ")}` : tile.receiptName || "No receipt"}
                value={money(tile.amountCents)}
                lead={
                  tile.receipts.length ? (
                    <span className="receipt-wall-lead">
                      {thumb ? <img src={receiptUrl(bookOf(tile), tile.id, thumb)} alt="" /> : <span>PDF</span>}
                      {tile.receipts.length > 1 ? <small className="receipt-more">+{tile.receipts.length - 1}</small> : null}
                    </span>
                  ) : (
                    <span>—</span>
                  )
                }
                onOpen={() => setOpenKey(`${tile.kind}-${tile.id}`)}
              />
            );
          })}
        </PeekList>
      ) : null}

      <BottomSheet open={Boolean(detail)} title={detail ? money(detail.amountCents) : "Receipt"} dialog onClose={() => setOpenKey(null)}>
        {detail ? (
          <div className="detail-sheet">
            {detail.receipts.length ? (
              <ReceiptGallery book={bookOf(detail)} entryId={detail.id} receipts={detail.receipts} title={`${detail.label} · ${money(detail.amountCents)}`} />
            ) : (
              <p className="empty">No receipt on this entry.</p>
            )}
            <DetailList
              rows={[
                { label: "Date", value: formatDateLong(detail.date) },
                { label: "Kind", value: detail.kind === "investment" ? "Investment" : "Expense" },
                { label: "Name", value: detail.kind === "expense" ? <CategoryLabel name={detail.label} /> : <PersonName name={detail.label} /> },
                { label: "Note", value: detail.note || "—" },
                {
                  label: "Entry",
                  value: (
                    <Link className="text-link" to={entryHref(detail.kind, detail.id)}>
                      Open entry
                    </Link>
                  ),
                },
              ]}
            />
          </div>
        ) : null}
      </BottomSheet>
    </div>
  );
}

import { useEffect, useState } from "react";
import { isImageReceipt, MAX_RECEIPTS, RECEIPT_ACCEPT, receiptCountLabel, receiptUrl, type ReceiptBook } from "../../receipts";
import type { Receipt } from "../../types";
import { Icon } from "../ui/Icon";
import { ReceiptViewer } from "./ReceiptViewer";

export function ReceiptInput({
  onPick,
  disabled = false,
  label = "Add receipts",
}: {
  onPick: (files: File[]) => void;
  disabled?: boolean;
  label?: string;
}) {
  return (
    <input
      className="sr-only"
      type="file"
      multiple
      accept={RECEIPT_ACCEPT}
      disabled={disabled}
      aria-label={label}
      onChange={(event) => {
        const files = [...(event.target.files ?? [])];
        event.target.value = "";
        if (files.length) onPick(files);
      }}
    />
  );
}

function LocalThumb({ file }: { file: File }) {
  const [src, setSrc] = useState("");
  useEffect(() => {
    if (!isImageReceipt(file)) return;
    const url = URL.createObjectURL(file);
    setSrc(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);
  return src ? <img src={src} alt="" /> : <span className="receipt-chip-pdf">PDF</span>;
}

/** Saved receipts plus newly picked files inside an entry form. */
export function ReceiptDraft({
  book,
  entryId,
  saved = [],
  onRemoveSaved,
  files,
  onRemoveFile,
  title,
}: {
  book: ReceiptBook;
  entryId?: string;
  saved?: Receipt[];
  onRemoveSaved?: (receipt: Receipt) => void;
  files: File[];
  onRemoveFile: (index: number) => void;
  title: string;
}) {
  const [viewing, setViewing] = useState<number | null>(null);
  const total = saved.length + files.length;
  if (!total) return null;
  return (
    <div className="receipt-draft">
      <ul className="receipt-chips" aria-label="Receipts">
        {entryId
          ? saved.map((receipt, index) => (
              <li key={receipt.id} className="receipt-chip">
                <button type="button" className="receipt-chip-open" title={receipt.name} aria-label={`View receipt ${receipt.name}`} onClick={() => setViewing(index)}>
                  {isImageReceipt(receipt) ? <img src={receiptUrl(book, entryId, receipt)} alt="" /> : <span className="receipt-chip-pdf">PDF</span>}
                </button>
                {onRemoveSaved ? (
                  <button type="button" className="receipt-chip-remove" aria-label={`Remove receipt ${receipt.name}`} title="Remove" onClick={() => onRemoveSaved(receipt)}>
                    <Icon name="x" />
                  </button>
                ) : null}
              </li>
            ))
          : null}
        {files.map((file, index) => (
          <li key={`${file.name}-${file.lastModified}-${index}`} className="receipt-chip new">
            <span className="receipt-chip-open" title={file.name} role="img" aria-label={`New receipt ${file.name}`}>
              <LocalThumb file={file} />
            </span>
            <button type="button" className="receipt-chip-remove" aria-label={`Remove ${file.name}`} title="Remove" onClick={() => onRemoveFile(index)}>
              <Icon name="x" />
            </button>
          </li>
        ))}
      </ul>
      <small className="receipt-draft-count">
        {total} of {MAX_RECEIPTS} receipts
      </small>
      {entryId && viewing != null ? <ReceiptViewer book={book} entryId={entryId} receipts={saved} start={viewing} title={title} onClose={() => setViewing(null)} /> : null}
    </div>
  );
}

/** Every saved receipt on an entry, for detail sheets. */
export function ReceiptGallery({
  book,
  entryId,
  receipts,
  title,
  onRemove,
  compact = false,
}: {
  book: ReceiptBook;
  entryId: string;
  receipts: Receipt[];
  title: string;
  onRemove?: (receipt: Receipt) => void;
  compact?: boolean;
}) {
  const [viewing, setViewing] = useState<number | null>(null);
  if (!receipts.length) return null;
  return (
    <div className="receipt-gallery">
      <ul className={compact ? "receipt-gallery-list compact" : receipts.length === 1 ? "receipt-gallery-list single" : "receipt-gallery-list"} aria-label="Receipts">
        {receipts.map((receipt, index) => (
          <li key={receipt.id}>
            <button type="button" className="detail-receipt" aria-label={`View receipt ${receipt.name}`} title={receipt.name} onClick={() => setViewing(index)}>
              {isImageReceipt(receipt) ? <img src={receiptUrl(book, entryId, receipt)} alt={`Receipt ${receipt.name}`} /> : <span>{receipt.name}</span>}
            </button>
            {onRemove ? (
              <button type="button" className="receipt-chip-remove" aria-label={`Remove receipt ${receipt.name}`} title="Remove receipt" onClick={() => onRemove(receipt)}>
                <Icon name="x" />
              </button>
            ) : null}
          </li>
        ))}
      </ul>
      {viewing != null ? <ReceiptViewer book={book} entryId={entryId} receipts={receipts} start={viewing} title={title} onClose={() => setViewing(null)} /> : null}
    </div>
  );
}

/** A compact way into the viewer from a list row. */
export function ReceiptButton({ book, entryId, receipts, title }: { book: ReceiptBook; entryId: string; receipts: Receipt[]; title: string }) {
  const [open, setOpen] = useState(false);
  if (!receipts.length) return null;
  return (
    <>
      <button
        type="button"
        className="icon-btn receipt-button"
        title={receipts.map((receipt) => receipt.name).join(", ")}
        aria-label={receipts.length === 1 ? `Open receipt ${receipts[0].name}` : `Open ${receiptCountLabel(receipts.length)}`}
        onClick={() => setOpen(true)}
      >
        <Icon name="paperclip" />
        {receipts.length > 1 ? <small>{receipts.length}</small> : null}
      </button>
      {open ? <ReceiptViewer book={book} entryId={entryId} receipts={receipts} title={title} onClose={() => setOpen(false)} /> : null}
    </>
  );
}

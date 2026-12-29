import { api, errorMessage, upload } from "./api";
import type { Receipt } from "./types";

export const MAX_RECEIPTS = 5;
export const RECEIPT_ACCEPT = "image/jpeg,image/png,image/webp,application/pdf";

export type ReceiptBook = "expenses" | "investments";

export function receiptUrl(book: ReceiptBook, entryId: string, receipt?: Receipt): string {
  const base = `/api/${book}/${entryId}/receipt`;
  return receipt?.id ? `${base}?file=${encodeURIComponent(receipt.id)}` : base;
}

export function isImageReceipt(receipt: { type: string }): boolean {
  return receipt.type.startsWith("image/");
}

export function receiptCountLabel(count: number): string {
  return count === 1 ? "1 receipt" : `${count} receipts`;
}

// Photos are shrunk before upload, so only PDFs must already fit the 5 MB server limit.
function receiptTooBig(file: File): boolean {
  return file.size > (file.type === "application/pdf" ? 5 : 25) * 1024 * 1024;
}

/** Keeps the usable files that still fit and explains anything left out. */
export function pickReceipts(picked: Iterable<File>, already: number): { files: File[]; error: string } {
  const files: File[] = [];
  let error = "";
  for (const file of picked) {
    if (!RECEIPT_ACCEPT.split(",").includes(file.type)) {
      error = "Choose a JPG, PNG, or WEBP photo, or a PDF.";
    } else if (receiptTooBig(file)) {
      error = `${file.name} is too large. PDF receipts must be 5 MB or smaller.`;
    } else if (already + files.length >= MAX_RECEIPTS) {
      error = `Up to ${MAX_RECEIPTS} receipts fit on one entry.`;
    } else {
      files.push(file);
    }
  }
  return { files, error };
}

/** Uploads one at a time so the receipts keep the order they were picked in. */
export async function uploadReceipts(book: ReceiptBook, entryId: string, files: File[]): Promise<{ failed: File[]; error: string }> {
  const failed: File[] = [];
  let error = "";
  for (const file of files) {
    try {
      await upload(receiptUrl(book, entryId), file);
    } catch (err) {
      failed.push(file);
      error = errorMessage(err, "Could not upload that receipt.");
    }
  }
  if (failed.length > 1) error = `${failed.length} receipts did not upload: ${error}`;
  else if (failed.length === 1) error = `${failed[0].name} did not upload: ${error}`;
  return { failed, error };
}

export async function deleteReceipt(book: ReceiptBook, entryId: string, receipt: Receipt): Promise<void> {
  await api(receiptUrl(book, entryId, receipt), { method: "DELETE" });
}

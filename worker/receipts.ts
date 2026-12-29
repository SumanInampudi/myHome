import type { BookDb } from "./types";

export const MAX_RECEIPTS = 5;

export type ReceiptKind = "expense" | "investment";

export type ReceiptInfo = { id: string; name: string; type: string; size: number | null };

export type ExtraReceiptRow = {
  id: string;
  file_key: string;
  file_name: string;
  file_type: string;
  file_size: number;
};

export type ReceiptColumns = {
  receipt_key: string | null;
  receipt_name: string | null;
  receipt_type: string | null;
  receipt_size: number | null;
  extra_receipts: string | null;
};

/** The first receipt stays on the entry row; later ones live in extra_receipts. */
export function receiptColumnsSql(alias: string, kind: ReceiptKind): string {
  return `${alias}.receipt_key AS receipt_key, ${alias}.receipt_name AS receipt_name, ${alias}.receipt_type AS receipt_type, ${alias}.receipt_size AS receipt_size,
    (SELECT json_group_array(json_object('id', x.id, 'name', x.file_name, 'type', x.file_type, 'size', x.file_size, 'at', x.created_at))
     FROM extra_receipts x WHERE x.entity_kind = '${kind}' AND x.entity_id = ${alias}.id) AS extra_receipts`;
}

export function receiptIdOf(key: string): string {
  return key.slice(key.lastIndexOf("/") + 1);
}

export function receiptsOf(row: ReceiptColumns): ReceiptInfo[] {
  const list: ReceiptInfo[] = [];
  if (row.receipt_key) {
    list.push({
      id: receiptIdOf(row.receipt_key),
      name: row.receipt_name || "receipt",
      type: row.receipt_type || "",
      size: row.receipt_size == null ? null : Number(row.receipt_size),
    });
  }
  if (row.extra_receipts && row.extra_receipts !== "[]") {
    const extras = JSON.parse(row.extra_receipts) as (ReceiptInfo & { at: string })[];
    extras.sort((a, b) => a.at.localeCompare(b.at) || a.id.localeCompare(b.id));
    for (const extra of extras) list.push({ id: extra.id, name: extra.name, type: extra.type, size: Number(extra.size) });
  }
  return list;
}

export async function extraReceiptsOf(db: BookDb, kind: ReceiptKind, entityId: string): Promise<ExtraReceiptRow[]> {
  const { results } = await db
    .prepare(
      `SELECT id, file_key, file_name, file_type, file_size FROM extra_receipts
       WHERE entity_kind = ? AND entity_id = ? ORDER BY created_at, id`,
    )
    .bind(kind, entityId)
    .all<ExtraReceiptRow>();
  return results;
}

import type { Hono } from "hono";
import { InputError } from "./errors";
import { extraReceiptsOf } from "./receipts";
import type { AppEnv } from "./types";

// The app offers Undo for 10 seconds; the extra time covers a slow phone connection.
const UNDO_WINDOW_MS = 30_000;

type Book = { kind: "expense" | "revenue"; table: string; select: string; linkedBy: string[] };

const BOOKS: Record<string, Book> = {
  expenses: {
    kind: "expense",
    table: "expenses",
    select: "SELECT entered_by, created_at, locked, receipt_key FROM expenses WHERE id = ?",
    linkedBy: ["SELECT 1 FROM bill_payments WHERE expense_id = ?", "SELECT 1 FROM assets WHERE expense_id = ?"],
  },
  revenues: {
    kind: "revenue",
    table: "revenues",
    select: "SELECT entered_by, created_at, locked, NULL AS receipt_key FROM revenues WHERE id = ?",
    linkedBy: ["SELECT 1 FROM charge_sessions WHERE revenue_id = ?"],
  },
};

type EntryRow = { entered_by: string; created_at: string; locked: number; receipt_key: string | null };

/** Takes back an entry its author saved moments ago. After the window, entries can only be edited or locked. */
export function registerUndo(app: Hono<AppEnv>) {
  for (const [path, book] of Object.entries(BOOKS)) {
    app.post(`/api/${path}/:id/undo`, async (c) => {
      const db = c.get("db");
      const id = c.req.param("id");
      const row = await db.prepare(book.select).bind(id).first<EntryRow>();
      if (!row) throw new InputError(`That ${book.kind} is no longer here.`, 404);
      if (row.entered_by !== c.get("user").id) throw new InputError(`Only the person who added this ${book.kind} can undo it.`, 403);
      if (Number(row.locked) === 1) throw new InputError(`That ${book.kind} is locked, so it stays.`, 409);
      if (Date.now() - Date.parse(row.created_at) > UNDO_WINDOW_MS) {
        throw new InputError(`Too late to undo. Edit the ${book.kind} instead.`, 409);
      }
      for (const sql of book.linkedBy) {
        if (await db.prepare(sql).bind(id).first()) throw new InputError(`That ${book.kind} is already linked to another record, so it stays.`, 409);
      }

      const extras = book.kind === "expense" ? await extraReceiptsOf(db, "expense", id) : [];
      await db.batch([
        db.prepare("DELETE FROM activity WHERE entity_kind = ? AND entity_id = ?").bind(book.kind, id),
        db.prepare("DELETE FROM extra_receipts WHERE entity_kind = ? AND entity_id = ?").bind(book.kind, id),
        db.prepare(`DELETE FROM ${book.table} WHERE id = ?`).bind(id),
      ]);
      const files = [row.receipt_key, ...extras.map((extra) => extra.file_key)].filter((key): key is string => Boolean(key));
      if (files.length) await c.env.RECEIPTS.delete(files);
      return c.json({ ok: true });
    });
  }
}

import { REMINDER_DAYS } from "./settingsSchema";
import type { Context, Hono } from "hono";
import { numberOf, optionalDay, optionalText, shortText } from "./db";
import { InputError } from "./errors";
import { istToday } from "./reports";
import type { AppEnv, BookDb } from "./types";
import { jsonObject, moneyCents, noteOf } from "./validate";

export const DOCUMENT_TYPES = [
  { id: "property", name: "Property" },
  { id: "agreement", name: "Agreement / Rental" },
  { id: "vehicle", name: "Vehicle" },
  { id: "insurance", name: "Insurance" },
  { id: "identity", name: "ID / Passport" },
  { id: "tax", name: "Tax" },
  { id: "medical", name: "Medical" },
  { id: "warranty", name: "Warranty / Bill" },
  { id: "other", name: "Other" },
] as const;

const TYPE_IDS = new Set<string>(DOCUMENT_TYPES.map((type) => type.id));
const MAX_BYTES = 25 * 1024 * 1024;
const FILE_TYPES = new Set([
  "application/pdf",
  "image/jpeg",
  "image/png",
  "image/webp",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
]);
const INLINE_TYPES = new Set(["application/pdf", "image/jpeg", "image/png", "image/webp"]);
export const EXPIRY_WINDOW_DAYS = 30;

type DocumentRow = {
  id: string;
  title: string;
  doc_type: string;
  party: string;
  signed_on: string | null;
  expires_on: string | null;
  amount_cents: number | null;
  note: string;
  locked: number;
  archived_at: string | null;
  archived_by_name: string | null;
  created_by_name: string;
  created_at: string;
};

type FileRow = {
  id: string;
  document_id: string;
  version: number;
  file_name: string;
  file_type: string;
  file_size: number;
  uploaded_by_name: string;
  uploaded_at: string;
};

type EventRow = { document_id: string; actor_name: string; action: string; detail: string; created_at: string };

type UploadFile = { size: number; name: string; type: string; arrayBuffer: () => Promise<ArrayBuffer> };

type DocumentInput = {
  title: string;
  docType: string;
  party: string;
  signedOn: string | null;
  expiresOn: string | null;
  amountCents: number | null;
  note: string;
};

function daysBetween(from: string, to: string): number {
  const [fy, fm, fd] = from.split("-").map(Number);
  const [ty, tm, td] = to.split("-").map(Number);
  return Math.round((Date.UTC(ty, tm - 1, td) - Date.UTC(fy, fm - 1, fd)) / 86_400_000);
}

function typeName(id: string): string {
  return DOCUMENT_TYPES.find((type) => type.id === id)?.name ?? "Other";
}

function textField(value: unknown): string | undefined {
  return typeof value === "string" ? value : undefined;
}

function readInput(source: Record<string, unknown>): DocumentInput {
  const title = shortText(source.title, "title", 120);
  const docType = typeof source.type === "string" && TYPE_IDS.has(source.type) ? source.type : "";
  if (!docType) throw new InputError("Choose a document type.");
  const party = optionalText(source.party, 120) ?? "";
  const signedOn = optionalDay(textField(source.signedOn));
  const expiresOn = optionalDay(textField(source.expiresOn));
  if (signedOn && expiresOn && expiresOn < signedOn) throw new InputError("The expiry date cannot be before the issue date.");
  const amountText = typeof source.amount === "string" ? source.amount.trim() : source.amount;
  const amountCents = amountText == null || amountText === "" ? null : moneyCents(amountText);
  const note = noteOf(source.note);
  return { title, docType, party, signedOn, expiresOn, amountCents, note };
}

function uploadFile(value: unknown): UploadFile {
  if (typeof value !== "object" || value === null) throw new InputError("Choose a file.");
  const file = value as UploadFile;
  if (typeof file.size !== "number" || typeof file.name !== "string" || typeof file.type !== "string" || typeof file.arrayBuffer !== "function") {
    throw new InputError("Choose a file.");
  }
  if (file.size < 1) throw new InputError("That file is empty.");
  if (file.size > MAX_BYTES) throw new InputError("Documents must be 25 MB or smaller.");
  if (!FILE_TYPES.has(file.type)) throw new InputError("Use a PDF, JPG, PNG, WEBP, or Word document.");
  return file;
}

function rupeeText(cents: number | null): string {
  if (cents == null) return "—";
  return `₹${(cents / 100).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function changes(before: DocumentRow, after: DocumentInput): string {
  const rows: [string, string, string][] = [
    ["Title", before.title, after.title],
    ["Type", typeName(before.doc_type), typeName(after.docType)],
    ["With", before.party || "—", after.party || "—"],
    ["Issued", before.signed_on ?? "—", after.signedOn ?? "—"],
    ["Expires", before.expires_on ?? "—", after.expiresOn ?? "—"],
    ["Amount", rupeeText(before.amount_cents), rupeeText(after.amountCents)],
    ["Note", before.note || "—", after.note || "—"],
  ];
  return rows
    .filter(([, was, now]) => was !== now)
    .map(([label, was, now]) => `${label}: ${was} → ${now}`)
    .join("\n");
}

async function logEvent(db: BookDb, documentId: string, actorName: string, action: string, detail = "") {
  await db
    .prepare("INSERT INTO document_events (id, document_id, actor_name, action, detail, created_at) VALUES (?, ?, ?, ?, ?, ?)")
    .bind(crypto.randomUUID(), documentId, actorName, action, detail, new Date().toISOString())
    .run();
}

async function documentRow(db: BookDb, id: string): Promise<DocumentRow> {
  const row = await db.prepare("SELECT * FROM documents WHERE id = ?").bind(id).first<DocumentRow>();
  if (!row) throw new InputError("That document is no longer here.", 404);
  return row;
}

function assertChangeable(row: DocumentRow) {
  if (row.archived_at) throw new InputError("That document is archived. Restore it first.");
  if (row.locked) throw new InputError("That document is locked and cannot be changed.");
}

async function storeFile(c: Context<AppEnv>, documentId: string, file: UploadFile, version: number) {
  const fileId = crypto.randomUUID();
  const key = `documents/${documentId}/${fileId}`;
  await c.env.RECEIPTS.put(key, await file.arrayBuffer(), { httpMetadata: { contentType: file.type } });
  try {
    await c.env.DB.prepare(
      "INSERT INTO document_files (id, document_id, version, file_key, file_name, file_type, file_size, uploaded_by_name, uploaded_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
    )
      .bind(fileId, documentId, version, key, file.name.slice(0, 180), file.type, file.size, c.get("user").name, new Date().toISOString())
      .run();
  } catch (error) {
    await c.env.RECEIPTS.delete(key);
    throw error;
  }
  return fileId;
}

export async function documentAlerts(db: BookDb, windowDays = EXPIRY_WINDOW_DAYS) {
  const today = istToday();
  const { results } = await db
    .prepare(
      `SELECT id, title, expires_on FROM documents
       WHERE archived_at IS NULL AND expires_on IS NOT NULL
       ORDER BY expires_on ASC`,
    )
    .all<{ id: string; title: string; expires_on: string }>();
  const items = results
    .map((row) => ({ id: row.id, title: row.title, expiresOn: row.expires_on, daysLeft: daysBetween(today, row.expires_on) }))
    .filter((row) => row.daysLeft <= windowDays);
  return { count: items.length, items: items.slice(0, 5) };
}

export function registerDocuments(app: Hono<AppEnv>) {
  app.get("/api/documents", async (c) => {
    const today = istToday();
    const [docs, files, events] = await Promise.all([
      c.env.DB.prepare("SELECT * FROM documents ORDER BY created_at DESC").all<DocumentRow>(),
      c.env.DB.prepare(
        `SELECT id, document_id, version, file_name, file_type, file_size, uploaded_by_name, uploaded_at
         FROM document_files ORDER BY version DESC`,
      ).all<FileRow>(),
      c.env.DB.prepare("SELECT document_id, actor_name, action, detail, created_at FROM document_events ORDER BY created_at DESC").all<EventRow>(),
    ]);
    const filesByDoc = new Map<string, FileRow[]>();
    for (const file of files.results) {
      const list = filesByDoc.get(file.document_id) ?? [];
      list.push(file);
      filesByDoc.set(file.document_id, list);
    }
    const eventsByDoc = new Map<string, EventRow[]>();
    for (const event of events.results) {
      const list = eventsByDoc.get(event.document_id) ?? [];
      list.push(event);
      eventsByDoc.set(event.document_id, list);
    }
    return c.json({
      today,
      expiryWindowDays: EXPIRY_WINDOW_DAYS,
      types: DOCUMENT_TYPES,
      documents: docs.results.map((row) => ({
        id: row.id,
        title: row.title,
        type: row.doc_type,
        typeName: typeName(row.doc_type),
        party: row.party,
        signedOn: row.signed_on,
        expiresOn: row.expires_on,
        daysLeft: row.expires_on ? daysBetween(today, row.expires_on) : null,
        amountCents: row.amount_cents == null ? null : numberOf(row.amount_cents),
        note: row.note,
        locked: Boolean(row.locked),
        archivedAt: row.archived_at,
        archivedByName: row.archived_by_name,
        createdByName: row.created_by_name,
        createdAt: row.created_at,
        files: (filesByDoc.get(row.id) ?? []).map((file) => ({
          id: file.id,
          version: numberOf(file.version),
          name: file.file_name,
          type: file.file_type,
          size: numberOf(file.file_size),
          uploadedByName: file.uploaded_by_name,
          uploadedAt: file.uploaded_at,
        })),
        history: (eventsByDoc.get(row.id) ?? []).map((event) => ({
          actorName: event.actor_name,
          action: event.action,
          detail: event.detail,
          at: event.created_at,
        })),
      })),
    });
  });

  app.get("/api/documents/alerts", async (c) => {
    const days = Number(c.req.query("days"));
    return c.json(await documentAlerts(c.env.DB, REMINDER_DAYS.includes(days as (typeof REMINDER_DAYS)[number]) ? days : EXPIRY_WINDOW_DAYS));
  });

  app.post("/api/documents", async (c) => {
    const form = await c.req.formData();
    const fields: Record<string, unknown> = {};
    for (const key of ["title", "type", "party", "signedOn", "expiresOn", "amount", "note"]) fields[key] = form.get(key) ?? "";
    const input = readInput(fields);
    const file = uploadFile(form.get("file"));
    const id = crypto.randomUUID();
    const actor = c.get("user").name;
    await c.env.DB.prepare(
      `INSERT INTO documents (id, title, doc_type, party, signed_on, expires_on, amount_cents, note, created_by_name, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
      .bind(id, input.title, input.docType, input.party, input.signedOn, input.expiresOn, input.amountCents, input.note, actor, new Date().toISOString())
      .run();
    try {
      await storeFile(c, id, file, 1);
    } catch (error) {
      await c.env.DB.prepare("DELETE FROM documents WHERE id = ?").bind(id).run();
      throw error;
    }
    await logEvent(c.env.DB, id, actor, "created", `Uploaded ${file.name.slice(0, 180)} (version 1).`);
    return c.json({ id });
  });

  app.patch("/api/documents/:id", async (c) => {
    const id = c.req.param("id");
    const current = await documentRow(c.env.DB, id);
    assertChangeable(current);
    const input = readInput(await jsonObject(c.req.raw));
    const detail = changes(current, input);
    const result = await c.env.DB.prepare(
      `UPDATE documents SET title = ?, doc_type = ?, party = ?, signed_on = ?, expires_on = ?, amount_cents = ?, note = ?
       WHERE id = ? AND locked = 0 AND archived_at IS NULL`,
    )
      .bind(input.title, input.docType, input.party, input.signedOn, input.expiresOn, input.amountCents, input.note, id)
      .run();
    if (!result.meta.changes) throw new InputError("That document is no longer here.", 404);
    if (detail) await logEvent(c.env.DB, id, c.get("user").name, "updated", detail);
    return c.json({ id });
  });

  app.post("/api/documents/:id/files", async (c) => {
    const id = c.req.param("id");
    const current = await documentRow(c.env.DB, id);
    assertChangeable(current);
    const form = await c.req.formData();
    const file = uploadFile(form.get("file"));
    const last = await c.env.DB.prepare("SELECT COALESCE(MAX(version), 0) AS v FROM document_files WHERE document_id = ?").bind(id).first<{ v: number }>();
    const version = numberOf(last?.v) + 1;
    await storeFile(c, id, file, version);
    await logEvent(c.env.DB, id, c.get("user").name, "version", `Uploaded ${file.name.slice(0, 180)} (version ${version}).`);
    return c.json({ id, version });
  });

  app.get("/api/documents/:id/files/:fileId", async (c) => {
    const id = c.req.param("id");
    const row = await c.env.DB.prepare("SELECT version, file_key, file_name, file_type FROM document_files WHERE document_id = ? AND id = ?")
      .bind(id, c.req.param("fileId"))
      .first<{ version: number; file_key: string; file_name: string; file_type: string }>();
    if (!row) throw new InputError("That file is no longer here.", 404);
    const object = await c.env.RECEIPTS.get(row.file_key);
    if (!object) throw new InputError("That file is missing from storage.", 404);
    const download = c.req.query("download") === "1" || !INLINE_TYPES.has(row.file_type);
    await logEvent(c.env.DB, id, c.get("user").name, download ? "downloaded" : "opened", `Version ${numberOf(row.version)} · ${row.file_name}`);
    const filename = row.file_name.replace(/[^\w.\- ()]+/g, "_").slice(0, 120) || "document";
    return new Response(object.body, {
      headers: {
        "Content-Type": row.file_type || object.httpMetadata?.contentType || "application/octet-stream",
        "Content-Disposition": `${download ? "attachment" : "inline"}; filename="${filename}"`,
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  });

  app.post("/api/documents/:id/lock", async (c) => {
    const id = c.req.param("id");
    const current = await documentRow(c.env.DB, id);
    if (current.archived_at) throw new InputError("That document is archived. Restore it first.");
    if (current.locked) return c.json({ ok: true });
    await c.env.DB.prepare("UPDATE documents SET locked = 1 WHERE id = ?").bind(id).run();
    await logEvent(c.env.DB, id, c.get("user").name, "locked");
    return c.json({ ok: true });
  });

  app.post("/api/documents/:id/archive", async (c) => {
    const id = c.req.param("id");
    const current = await documentRow(c.env.DB, id);
    if (current.archived_at) return c.json({ ok: true });
    const actor = c.get("user").name;
    await c.env.DB.prepare("UPDATE documents SET archived_at = ?, archived_by_name = ? WHERE id = ?").bind(new Date().toISOString(), actor, id).run();
    await logEvent(c.env.DB, id, actor, "archived");
    return c.json({ ok: true });
  });

  app.post("/api/documents/:id/restore", async (c) => {
    const id = c.req.param("id");
    const current = await documentRow(c.env.DB, id);
    if (!current.archived_at) return c.json({ ok: true });
    await c.env.DB.prepare("UPDATE documents SET archived_at = NULL, archived_by_name = NULL WHERE id = ?").bind(id).run();
    await logEvent(c.env.DB, id, c.get("user").name, "restored");
    return c.json({ ok: true });
  });
}

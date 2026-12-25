import type { BookDb } from "./types";

export type ActivityEntry = {
  action: "created" | "updated";
  actorName: string;
  detail: string;
  at: string;
};

type ActivityRow = {
  entity_id: string;
  actor_name: string;
  action: string;
  detail: string;
  created_at: string;
};

const inr = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export function rupees(cents: number): string {
  return inr.format(cents / 100);
}

export function calendarDay(iso: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!match) return iso;
  return `${match[3]}/${match[2]}/${match[1]}`;
}

export function clip(value: string): string {
  const clean = value.replace(/\s+/g, " ").trim();
  if (!clean) return "—";
  return clean.length > 80 ? `${clean.slice(0, 77)}…` : clean;
}

export function createdDetail(lines: { label: string; value: string }[]): string {
  const text = lines
    .filter((line) => line.value !== "—")
    .map((line) => `${line.label}: ${line.value}`)
    .join("\n");
  return text || "Created.";
}

export function changeDetail(lines: { label: string; before: string; after: string }[]): string | null {
  const changed = lines.filter((line) => line.before !== line.after);
  if (changed.length === 0) return null;
  return changed.map((line) => `${line.label}: ${line.before} → ${line.after}`).join("\n");
}

export async function recordActivity(
  db: BookDb,
  input: { kind: "expense" | "investment" | "revenue"; entityId: string; actorName: string; action: "created" | "updated"; detail: string },
): Promise<void> {
  await db
    .prepare("INSERT INTO activity (id, entity_kind, entity_id, actor_name, action, detail, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)")
    .bind(crypto.randomUUID(), input.kind, input.entityId, input.actorName, input.action, input.detail, new Date().toISOString())
    .run();
}

function entryOf(row: ActivityRow): ActivityEntry {
  return {
    action: row.action === "updated" ? "updated" : "created",
    actorName: row.actor_name,
    detail: row.detail,
    at: row.created_at,
  };
}

export async function logsFor(db: BookDb, kind: "expense" | "investment" | "revenue", entityId: string): Promise<ActivityEntry[]> {
  const { results } = await db
    .prepare("SELECT entity_id, actor_name, action, detail, created_at FROM activity WHERE entity_kind = ? AND entity_id = ? ORDER BY created_at ASC, id ASC")
    .bind(kind, entityId)
    .all<ActivityRow>();
  return results.map(entryOf);
}

export async function logsByEntity(db: BookDb, kind: "expense" | "investment" | "revenue"): Promise<Map<string, ActivityEntry[]>> {
  const { results } = await db
    .prepare("SELECT entity_id, actor_name, action, detail, created_at FROM activity WHERE entity_kind = ? ORDER BY created_at ASC, id ASC")
    .bind(kind)
    .all<ActivityRow>();
  const grouped = new Map<string, ActivityEntry[]>();
  for (const row of results) {
    const list = grouped.get(row.entity_id) ?? [];
    list.push(entryOf(row));
    grouped.set(row.entity_id, list);
  }
  return grouped;
}

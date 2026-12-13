import { InputError } from "./errors";

export function numberOf(value: unknown): number {
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) ? parsed : 0;
}

export function optionalDay(value: string | undefined | null): string | null {
  if (!value) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new InputError("Choose a valid date.");
  const [year, month, date] = value.split("-").map(Number);
  const parsed = new Date(Date.UTC(year, month - 1, date));
  if (parsed.getUTCFullYear() !== year || parsed.getUTCMonth() !== month - 1 || parsed.getUTCDate() !== date) {
    throw new InputError("Choose a valid date.");
  }
  return value;
}

export function shortText(value: unknown, label: string, max = 80): string {
  if (typeof value !== "string") throw new InputError(`Enter a ${label}.`);
  const text = value.trim().replace(/\s+/g, " ");
  if (text.length < 2 || text.length > max) throw new InputError(`${label[0].toUpperCase()}${label.slice(1)} should be 2 to ${max} characters.`);
  return text;
}

export function optionalText(value: unknown, max = 80): string | null {
  if (value == null || value === "") return null;
  if (typeof value !== "string") throw new InputError("That field should be text.");
  const text = value.trim().replace(/\s+/g, " ");
  if (!text) return null;
  if (text.length > max) throw new InputError(`Keep it under ${max} characters.`);
  return text;
}

export function wholeNumber(value: unknown, label: string, min: number, max: number): number {
  const text = typeof value === "number" ? String(value) : typeof value === "string" ? value.trim() : "";
  if (!/^\d+$/.test(text)) throw new InputError(`Enter ${label} as a whole number.`);
  const parsed = Number(text);
  if (parsed < min || parsed > max) throw new InputError(`${label[0].toUpperCase()}${label.slice(1)} should be ${min} to ${max}.`);
  return parsed;
}

/** IST midnight of a calendar day, as a UTC ISO timestamp, for comparing with created_at. */
export function istStartUtc(day: string): string {
  const [year, month, date] = day.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, date) - 330 * 60 * 1000).toISOString();
}

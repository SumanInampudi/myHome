import { InputError } from "./errors";

export async function jsonObject(request: Request): Promise<Record<string, unknown>> {
  let value: unknown;
  try {
    value = await request.json();
  } catch {
    throw new InputError("The form could not be read.");
  }
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new InputError("The form could not be read.");
  }
  return value as Record<string, unknown>;
}

export function moneyCents(value: unknown): number {
  const text = typeof value === "number" && Number.isFinite(value) ? value.toFixed(2) : typeof value === "string" ? value.trim() : "";
  if (!/^\d+(\.\d{1,2})?$/.test(text)) {
    throw new InputError("Enter an amount in rupees and paise, like 125.50.");
  }
  const [dollars, cents = ""] = text.split(".");
  const amount = Number(dollars) * 100 + Number(cents.padEnd(2, "0"));
  if (!Number.isSafeInteger(amount) || amount < 1 || amount > 1_000_000_000_00) {
    throw new InputError("Enter an amount greater than zero.");
  }
  return amount;
}

export function day(value: unknown, label: string): string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new InputError(`Choose a ${label}.`);
  }
  const [year, month, date] = value.split("-").map(Number);
  const parsed = new Date(Date.UTC(year, month - 1, date));
  if (parsed.getUTCFullYear() !== year || parsed.getUTCMonth() !== month - 1 || parsed.getUTCDate() !== date) {
    throw new InputError(`Choose a valid ${label}.`);
  }
  return value;
}

export function noteOf(value: unknown): string {
  if (value == null || value === "") return "";
  if (typeof value !== "string") throw new InputError("The note should be text.");
  const note = value.trim();
  if (note.length > 400) throw new InputError("Keep the note under 400 characters.");
  return note;
}

export function personName(value: unknown, label: string): string {
  if (typeof value !== "string") throw new InputError(`Enter a ${label.toLowerCase()}.`);
  const name = value.trim().replace(/\s+/g, " ");
  if (name.length < 2 || name.length > 80) throw new InputError(`${label} should be 2 to 80 characters.`);
  return name;
}

export function emailOf(value: unknown): string {
  if (typeof value !== "string") throw new InputError("Enter an email.");
  const email = value.trim().toLowerCase();
  if (email.length > 120 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new InputError("Enter a valid email.");
  }
  return email;
}

export function passwordOf(value: unknown): string {
  if (typeof value !== "string" || value.length < 8 || value.length > 200) {
    throw new InputError("Use a password of at least 8 characters.");
  }
  return value;
}

export function requiredId(value: unknown, message: string): string {
  if (typeof value !== "string") throw new InputError(message);
  const id = value.trim();
  if (id.length < 1 || id.length > 80) throw new InputError(message);
  return id;
}

export function labelName(value: unknown, label: string): string {
  if (typeof value !== "string") throw new InputError(`Enter a ${label}.`);
  const name = value.trim().replace(/\s+/g, " ");
  if (name.length < 2 || name.length > 40) throw new InputError(`${label[0].toUpperCase()}${label.slice(1)} should be 2 to 40 characters.`);
  return name;
}

export function isUnique(error: unknown): boolean {
  return String(error).includes("UNIQUE");
}

import { shrinkImage } from "./shrinkImage";

export class ApiError extends Error {
  status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

let onUnauthorized: (() => void) | null = null;

export function setUnauthorizedHandler(handler: (() => void) | null): void {
  onUnauthorized = handler;
}

/** Prefer the real error text from API or browser failures. */
export function errorMessage(err: unknown, fallback = "Something went wrong. Try again."): string {
  if (err instanceof ApiError) {
    const text = err.message.replace(/\s+/g, " ").trim();
    return text || fallback;
  }
  if (err instanceof Error) {
    const text = err.message.replace(/\s+/g, " ").trim();
    if (text) return text;
  }
  if (typeof err === "string") {
    const text = err.replace(/\s+/g, " ").trim();
    if (text) return text;
  }
  return fallback;
}

function readErrorBody(payload: unknown, status: number, statusText: string): string {
  if (payload && typeof payload === "object") {
    const body = payload as Record<string, unknown>;
    for (const key of ["error", "message", "detail"] as const) {
      const value = body[key];
      if (typeof value === "string" && value.trim()) return value.replace(/\s+/g, " ").trim();
    }
    if (Array.isArray(body.errors)) {
      const parts = body.errors
        .map((item) => {
          if (typeof item === "string") return item;
          if (item && typeof item === "object" && typeof (item as { message?: unknown }).message === "string") {
            return (item as { message: string }).message;
          }
          return "";
        })
        .map((part) => part.trim())
        .filter(Boolean);
      if (parts.length) return parts.join(" · ");
    }
  }
  if (typeof payload === "string" && payload.trim()) return payload.replace(/\s+/g, " ").trim();
  const label = statusText.trim() || "failed";
  return `Request ${label} (${status}).`;
}

async function readPayload(response: Response): Promise<unknown> {
  const text = await response.text().catch(() => "");
  if (!text) return null;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return text;
  }
}

export const DATA_CHANGED = "mypocket:data-changed";
export const BOOKS_REFRESH = "mypocket:refresh";

export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const headers = new Headers(init?.headers);
  headers.set("X-EvLeaf", "1");
  if (init?.body != null && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");

  let response: Response;
  try {
    response = await fetch(path, { ...init, headers, credentials: "same-origin" });
  } catch (err) {
    throw new ApiError(0, errorMessage(err, "Network error. Check your connection and try again."));
  }

  const payload = await readPayload(response);
  if (!response.ok) {
    if (response.status === 401 && !path.startsWith("/api/auth/login")) onUnauthorized?.();
    throw new ApiError(response.status, readErrorBody(payload, response.status, response.statusText));
  }
  const method = (init?.method ?? "GET").toUpperCase();
  if (method !== "GET" && !path.startsWith("/api/profile") && !path.startsWith("/api/auth") && !path.startsWith("/api/push") && !path.startsWith("/api/passkeys") && path !== "/api/reminders/seen") {
    window.dispatchEvent(new Event(DATA_CHANGED));
  }
  return payload as T;
}

export async function upload<T>(path: string, file: File, fields?: Record<string, string>): Promise<T> {
  const body = new FormData();
  body.set("file", await shrinkImage(file));
  for (const [key, value] of Object.entries(fields ?? {})) body.set(key, value);

  let response: Response;
  try {
    response = await fetch(path, {
      method: "POST",
      headers: { "X-EvLeaf": "1" },
      body,
      credentials: "same-origin",
    });
  } catch (err) {
    throw new ApiError(0, errorMessage(err, "Network error while uploading. Check your connection and try again."));
  }

  const payload = await readPayload(response);
  if (!response.ok) {
    if (response.status === 401) onUnauthorized?.();
    throw new ApiError(response.status, readErrorBody(payload, response.status, response.statusText));
  }
  return payload as T;
}

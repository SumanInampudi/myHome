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

export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const headers = new Headers(init?.headers);
  headers.set("X-EvLeaf", "1");
  if (init?.body != null && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");

  const response = await fetch(path, { ...init, headers, credentials: "same-origin" });
  const payload = (await response.json().catch(() => null)) as { error?: string } | null;
  if (!response.ok) {
    if (response.status === 401 && !path.startsWith("/api/auth/login")) onUnauthorized?.();
    throw new ApiError(response.status, payload?.error || "The request failed.");
  }
  return payload as T;
}

export async function upload<T>(path: string, file: File): Promise<T> {
  const body = new FormData();
  body.set("file", file);
  const response = await fetch(path, {
    method: "POST",
    headers: { "X-EvLeaf": "1" },
    body,
    credentials: "same-origin",
  });
  const payload = (await response.json().catch(() => null)) as { error?: string } | null;
  if (!response.ok) {
    if (response.status === 401) onUnauthorized?.();
    throw new ApiError(response.status, payload?.error || "The upload failed.");
  }
  return payload as T;
}

import type { Context } from "hono";
import { getCookie, setCookie } from "hono/cookie";
import type { AppEnv, BookDb, ReadSession } from "./types";

const BOOKMARK_COOKIE = "mypocket_bookmark";
const BOOKMARK_PATTERN = /^[A-Za-z0-9+/=_.:-]{8,2048}$/;

export function localRequest(url: string): boolean {
  const host = new URL(url).hostname;
  return host === "localhost" || host === "127.0.0.1" || host === "[::1]" || host === "::1";
}

export function openBookSession(db: D1Database, bookmark: string | undefined): ReadSession {
  if (typeof db.withSession !== "function") return db;
  const anchor = bookmark && BOOKMARK_PATTERN.test(bookmark) ? bookmark : "first-unconstrained";
  try {
    return db.withSession(anchor);
  } catch {
    return db.withSession("first-unconstrained");
  }
}

export function rememberBookmark(c: Context<AppEnv>, session: BookDb): void {
  if (!("getBookmark" in session) || typeof session.getBookmark !== "function") return;
  const bookmark = session.getBookmark();
  if (!bookmark || !BOOKMARK_PATTERN.test(bookmark)) return;
  if (getCookie(c, BOOKMARK_COOKIE) === bookmark) return;
  setCookie(c, BOOKMARK_COOKIE, bookmark, {
    httpOnly: true,
    secure: new URL(c.req.url).protocol === "https:",
    sameSite: "Lax",
    path: "/",
    maxAge: 30 * 24 * 60 * 60,
  });
}

export function requestBookmark(c: Context<AppEnv>): string | undefined {
  return getCookie(c, BOOKMARK_COOKIE);
}

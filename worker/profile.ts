import type { Hono } from "hono";
import { endOtherSessions } from "./auth";
import { InputError } from "./errors";
import { cleanSettings } from "./settingsSchema";
import { jsonObject } from "./validate";
import type { AppEnv } from "./types";

const MAX_PHOTO = 1024 * 1024;
const PHOTO_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

type PhotoFile = { size: number; type: string; arrayBuffer(): Promise<ArrayBuffer> };

/** The version part of a stored key, used to refresh the browser's copy after a change. */
export function avatarOf(key: string | null | undefined): string | null {
  return key ? key.slice(key.lastIndexOf("/") + 1) : null;
}

function photoFile(value: unknown): PhotoFile | null {
  if (typeof value !== "object" || value === null) return null;
  const file = value as PhotoFile;
  return typeof file.size === "number" && typeof file.type === "string" && typeof file.arrayBuffer === "function" ? file : null;
}

export function registerProfile(app: Hono<AppEnv>) {
  app.put("/api/profile/settings", async (c) => {
    const settings = cleanSettings(await jsonObject(c.req.raw));
    await c.get("db").prepare("UPDATE users SET settings = ? WHERE id = ?").bind(JSON.stringify(settings), c.get("user").id).run();
    return c.json({ settings });
  });

  app.post("/api/profile/sign-out-others", async (c) => {
    return c.json({ ended: await endOtherSessions(c, c.get("user").id) });
  });

  app.post("/api/profile/photo", async (c) => {
    const db = c.get("db");
    const user = c.get("user");
    const form = await c.req.formData().catch(() => null);
    const file = photoFile(form?.get("file"));
    if (!file || file.size < 1) throw new InputError("Choose a photo.");
    if (!PHOTO_TYPES.has(file.type)) throw new InputError("Use a JPG, PNG or WEBP photo.");
    if (file.size > MAX_PHOTO) throw new InputError("That photo is too large. Try another one.");
    const current = await db.prepare("SELECT avatar_key FROM users WHERE id = ?").bind(user.id).first<{ avatar_key: string | null }>();
    const key = `avatars/${user.id}/${crypto.randomUUID()}`;
    await c.env.RECEIPTS.put(key, await file.arrayBuffer(), { httpMetadata: { contentType: file.type } });
    try {
      await db.prepare("UPDATE users SET avatar_key = ? WHERE id = ?").bind(key, user.id).run();
    } catch (error) {
      await c.env.RECEIPTS.delete(key);
      throw error;
    }
    if (current?.avatar_key) await c.env.RECEIPTS.delete(current.avatar_key);
    return c.json({ avatar: avatarOf(key) });
  });

  app.delete("/api/profile/photo", async (c) => {
    const db = c.get("db");
    const user = c.get("user");
    const current = await db.prepare("SELECT avatar_key FROM users WHERE id = ?").bind(user.id).first<{ avatar_key: string | null }>();
    if (current?.avatar_key) {
      await db.prepare("UPDATE users SET avatar_key = NULL WHERE id = ?").bind(user.id).run();
      await c.env.RECEIPTS.delete(current.avatar_key);
    }
    return c.json({ avatar: null });
  });

  app.get("/api/avatars/:id", async (c) => {
    const row = await c
      .get("db")
      .prepare("SELECT avatar_key FROM users WHERE id = ?")
      .bind(c.req.param("id"))
      .first<{ avatar_key: string | null }>();
    if (!row?.avatar_key) throw new InputError("No profile photo.", 404);
    const object = await c.env.RECEIPTS.get(row.avatar_key);
    if (!object) throw new InputError("No profile photo.", 404);
    const type = object.httpMetadata?.contentType ?? "";
    return new Response(object.body, {
      headers: {
        "Content-Type": PHOTO_TYPES.has(type) ? type : "image/jpeg",
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": c.req.query("v") === avatarOf(row.avatar_key) ? "private, max-age=604800" : "private, no-cache",
      },
    });
  });
}

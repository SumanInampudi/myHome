import { Hono, type Context } from "hono";
import schemaSql from "../migrations/0001_init.sql?raw";
import alterSql from "../migrations/0002_receipts.sql?raw";
import activitySql from "../migrations/0003_activity.sql?raw";
import reviewSql from "../migrations/0004_review.sql?raw";
import investmentReceiptSql from "../migrations/0005_investment_receipts.sql?raw";
import monthCloseSql from "../migrations/0006_month_closes.sql?raw";
import vendorTaxSql from "../migrations/0007_vendor_tax.sql?raw";
import settlementSql from "../migrations/0008_settlements.sql?raw";
import billSql from "../migrations/0009_bills.sql?raw";
import chargingSql from "../migrations/0010_charging.sql?raw";
import budgetSql from "../migrations/0011_budgets.sql?raw";
import capitalCallSql from "../migrations/0012_capital_calls.sql?raw";
import assetSql from "../migrations/0013_assets.sql?raw";
import paymentMethodSql from "../migrations/0014_payment_method.sql?raw";
import investmentLockSql from "../migrations/0015_investment_lock.sql?raw";
import ledgerLockSql from "../migrations/0016_ledger_lock.sql?raw";
import schemaFlagsSql from "../migrations/0017_schema_flags.sql?raw";
import paymentMethodsSql from "../migrations/0018_payment_methods.sql?raw";
import receivablesSql from "../migrations/0019_receivables.sql?raw";
import receivableInterestSql from "../migrations/0020_receivable_interest.sql?raw";
import receivableLockSql from "../migrations/0021_receivable_lock.sql?raw";
import receivableRateSql from "../migrations/0022_receivable_rate.sql?raw";
import cashSql from "../migrations/0023_cash_pocket.sql?raw";
import revenuePaymentSql from "../migrations/0024_revenue_payment.sql?raw";
import payablesSql from "../migrations/0025_payables.sql?raw";
import payableInterestSql from "../migrations/0026_payable_interest.sql?raw";
import documentsSql from "../migrations/0027_documents.sql?raw";
import accountsSql from "../migrations/0028_accounts.sql?raw";
import lentFromSql from "../migrations/0029_lent_from.sql?raw";
import fundsSql from "../migrations/0030_mutual_funds.sql?raw";
import fundLinesSql from "../migrations/0031_fund_lines.sql?raw";
import receiptsAttemptsSql from "../migrations/0032_receipts_attempts.sql?raw";
import creditCardsSql from "../migrations/0033_credit_cards.sql?raw";
import profileSettingsSql from "../migrations/0034_profile_settings.sql?raw";
import passkeysSql from "../migrations/0035_passkeys.sql?raw";
import signInsSql from "../migrations/0036_sign_ins.sql?raw";
import notificationsSql from "../migrations/0037_notifications.sql?raw";
import remindersSql from "../migrations/0038_reminders.sql?raw";
import expenseSpreadSql from "../migrations/0039_expense_spread.sql?raw";
import { avatarOf, registerProfile } from "./profile";
import { parseSettings } from "./settingsSchema";
import { deviceOf, devicesFor, registerDevices } from "./devices";
import { registerPasskeys } from "./passkeys";
import { notifyReview, notifySharedReminder, notifySignIn, notifyTransaction, registerPush, sendDailyReminders } from "./push";
import { registerReminders } from "./reminders";
import { readSpread, spreadOf, spreadText } from "./spread";
import type { Env } from "./types";
import { CARD_METHOD } from "./cardCycle";
import { registerCards } from "./cards";
import { LOGIN_LIMIT, NETWORK_LIMIT, clearAttempts, networkOf, noteFailure, refuseIfLocked } from "./attempts";
import { MAX_RECEIPTS, extraReceiptsOf, receiptColumnsSql, receiptIdOf, receiptsOf, type ReceiptColumns } from "./receipts";
import { registerUndo } from "./undo";
import { calendarDay, changeDetail, clip, createdDetail, logsByEntity, logsFor, recordActivity, rupees, type ActivityEntry } from "./activity";
import { endSession, extendSession, hadSession, hashPassword, readSession, safeEqual, sessionHash, startSession, verifyPassword } from "./auth";
import { buildDigest, registerBooks } from "./books";
import { InputError } from "./errors";
import { assetTotals, capitalOwed, registerMoney, settleSnapshot } from "./money";
import { mondayOf } from "./pure";
import { billsNeedingAction, chargingStats, registerStation } from "./station";
import { registerReceivables } from "./receivables";
import { accountForMethod, entryAccountSql, registerAccounts } from "./accounts";
import { registerCash } from "./cash";
import { registerFunds } from "./funds";
import { registerPocket } from "./pocket";
import { registerDocuments } from "./documents";
import { registerPayables } from "./payables";
import {
  attentionItems,
  buildMonthSheet,
  closedMonthList,
  istMonth,
  parseMonth,
  partnerShares,
  repeatIds,
  repeatLastMonthExpenses,
  setMonthClosed,
  shiftMonth,
  withClosedMonth,
} from "./months";
import { buildReport, istToday, monthSnapshot } from "./reports";
import { localRequest, openBookSession, rememberBookmark, requestBookmark } from "./session";
import type { AppEnv, BookDb } from "./types";
import {
  day,
  emailOf,
  isUnique,
  jsonObject,
  labelName,
  moneyCents,
  noteOf,
  passwordOf,
  personName,
  requiredId,
} from "./validate";

const MAX_PARTNERS = 5;
const PUBLIC_PATHS = new Set(["/api/health", "/api/me", "/api/auth/login", "/api/auth/logout", "/api/auth/register", "/api/auth/login/passkey/options", "/api/auth/login/passkey"]);

const app = new Hono<AppEnv>();

let ready: Promise<void> | undefined;

function statements(sql: string): string[] {
  return sql
    .split(/;\s*(?:\n|$)/)
    .map((statement) => statement.trim())
    .filter((statement) => statement.length > 0 && !statement.startsWith("--"));
}

async function applyScript(db: BookDb, sql: string): Promise<void> {
  for (const query of statements(sql)) {
    try {
      await db.prepare(query).run();
    } catch (error) {
      const message = String(error).toLowerCase();
      if (message.includes("duplicate column") || message.includes("already exists")) continue;
      throw error;
    }
  }
}

function ensureDb(db: BookDb): Promise<void> {
  if (!ready) {
    const queries = statements(schemaSql);
    ready = db
      .batch(queries.map((query) => db.prepare(query)))
      .then(() => applyScript(db, alterSql))
      .then(() => applyScript(db, activitySql))
      .then(() => applyScript(db, reviewSql))
      .then(() => applyScript(db, investmentReceiptSql))
      .then(() => applyScript(db, monthCloseSql))
      .then(() => applyScript(db, vendorTaxSql))
      .then(() => applyScript(db, settlementSql))
      .then(() => applyScript(db, billSql))
      .then(() => applyScript(db, chargingSql))
      .then(() => applyScript(db, budgetSql))
      .then(() => applyScript(db, capitalCallSql))
      .then(() => applyScript(db, assetSql))
      .then(() => applyScript(db, paymentMethodSql))
      .then(() => applyScript(db, investmentLockSql))
      .then(() => applyScript(db, ledgerLockSql))
      .then(() => applyScript(db, schemaFlagsSql))
      .then(() => applyScript(db, paymentMethodsSql))
      .then(() => applyScript(db, receivablesSql))
      .then(() => applyScript(db, receivableInterestSql))
      .then(() => applyScript(db, receivableLockSql))
      .then(() => applyScript(db, receivableRateSql))
      .then(() => applyScript(db, cashSql))
      .then(() => applyScript(db, revenuePaymentSql))
      .then(() => applyScript(db, payablesSql))
      .then(() => applyScript(db, payableInterestSql))
      .then(() => applyScript(db, documentsSql))
      .then(() => applyScript(db, accountsSql))
      .then(() => applyScript(db, lentFromSql))
      .then(() => applyScript(db, fundsSql))
      .then(() => applyScript(db, fundLinesSql))
      .then(() => applyScript(db, receiptsAttemptsSql))
      .then(() => applyScript(db, creditCardsSql))
      .then(() => applyScript(db, profileSettingsSql))
      .then(() => applyScript(db, passkeysSql))
      .then(() => applyScript(db, signInsSql))
      .then(() => applyScript(db, notificationsSql))
      .then(() => applyScript(db, remindersSql))
      .then(() => applyScript(db, expenseSpreadSql))
      .then(() => relaxPayablePaymentsOnce(db))
      .then(() => lockAllExpensesOnce(db))
      .catch((error: unknown) => {
        ready = undefined;
        console.error("Schema failed", queries.length, queries[0]?.slice(0, 180));
        throw error;
      });
  }
  return ready;
}

async function relaxPayablePaymentsOnce(db: BookDb): Promise<void> {
  const done = await db.prepare("SELECT key FROM schema_flags WHERE key = ?").bind("payable_payments_allow_zero").first();
  if (done) return;
  const columns = await db.prepare("PRAGMA table_info(payable_payments)").all<{ name: string }>();
  if (!columns.results.some((column) => column.name === "interest_cents")) return;
  await db.batch([
    db.prepare(`CREATE TABLE IF NOT EXISTS payable_payments_rebuild (
      id TEXT PRIMARY KEY,
      payable_id TEXT NOT NULL REFERENCES payables(id) ON DELETE CASCADE,
      paid_on TEXT NOT NULL,
      amount_cents INTEGER NOT NULL DEFAULT 0 CHECK (amount_cents >= 0),
      interest_cents INTEGER NOT NULL DEFAULT 0 CHECK (interest_cents >= 0),
      paid_from TEXT NOT NULL DEFAULT 'bank',
      note TEXT NOT NULL DEFAULT '',
      created_by TEXT NOT NULL REFERENCES users(id),
      created_at TEXT NOT NULL
    )`),
    db.prepare(`INSERT OR IGNORE INTO payable_payments_rebuild
      (id, payable_id, paid_on, amount_cents, interest_cents, paid_from, note, created_by, created_at)
      SELECT id, payable_id, paid_on, amount_cents, COALESCE(interest_cents, 0), COALESCE(paid_from, 'bank'), note, created_by, created_at
      FROM payable_payments`),
    db.prepare("DROP TABLE payable_payments"),
    db.prepare("ALTER TABLE payable_payments_rebuild RENAME TO payable_payments"),
    db.prepare("CREATE INDEX IF NOT EXISTS idx_payable_payments_payable ON payable_payments(payable_id)"),
    db.prepare("CREATE INDEX IF NOT EXISTS idx_payable_payments_paid_on ON payable_payments(paid_on)"),
    db.prepare("INSERT INTO schema_flags (key, done_at) VALUES (?, ?)").bind("payable_payments_allow_zero", new Date().toISOString()),
  ]);
}

async function lockAllExpensesOnce(db: BookDb): Promise<void> {
  const done = await db.prepare("SELECT key FROM schema_flags WHERE key = ?").bind("expenses_locked_all").first();
  if (done) return;
  await db.prepare("UPDATE expenses SET locked = 1").run();
  await db.prepare("INSERT INTO schema_flags (key, done_at) VALUES (?, ?)").bind("expenses_locked_all", new Date().toISOString()).run();
}

function publicError(error: unknown): string {
  if (!(error instanceof Error)) return "Something went wrong. Try again.";
  const message = error.message.replace(/\s+/g, " ").trim();
  if (!message) return "Something went wrong. Try again.";
  // Keep SQL internals private, but still say what failed.
  if (/select |insert |update |delete |pragma |sqlite|d1_/i.test(message)) {
    const hint = message.length > 120 ? `${message.slice(0, 117)}…` : message;
    return `Database error: ${hint}`;
  }
  if (message.length > 280) return `${message.slice(0, 277)}…`;
  return message;
}

app.onError((error, c) => {
  if (error instanceof InputError) {
    const status = error.status as 400 | 401 | 403 | 404 | 409 | 429;
    return c.json({ error: error.message }, status);
  }
  console.error(error);
  return c.json({ error: publicError(error) }, 500);
});

app.use("/api/*", async (c, next) => {
  if (c.req.method !== "GET" && c.req.method !== "HEAD" && c.req.header("x-evleaf") !== "1") {
    return c.json({ error: "Bad request" }, 400);
  }
  const session = openBookSession(c.env.DB, requestBookmark(c));
  c.set("db", session);
  try {
    // Local dev still builds the schema on first request. The live database is migrated at deploy.
    if (localRequest(c.req.url)) await ensureDb(session);
    if (!PUBLIC_PATHS.has(c.req.path)) {
      const user = await readSession(c);
      if (!user) return c.json({ error: "Sign in required" }, 401);
      c.set("user", user);
    }
    await next();
  } finally {
    rememberBookmark(c, session);
  }
});

app.get("/api/health", (c) => c.json({ ok: true }));

app.get("/api/me", async (c) => {
  const user = await readSession(c);
  if (!user) return c.json({ user, expired: hadSession(c) });
  const row = await c.get("db").prepare("SELECT avatar_key, settings FROM users WHERE id = ?").bind(user.id).first<{ avatar_key: string | null; settings: string | null }>();
  return c.json({ user: { ...user, avatar: avatarOf(row?.avatar_key), settings: parseSettings(row?.settings) } });
});

registerProfile(app);
registerPasskeys(app);

app.post("/api/auth/register", async (c) => {
  const input = await jsonObject(c.req.raw);
  const name = personName(input.name, "Name");
  const email = emailOf(input.email);
  const password = passwordOf(input.password);
  const signupCode = typeof input.signupCode === "string" ? input.signupCode.trim() : "";
  const expected = c.env.SIGNUP_CODE ?? "";
  if (!expected || !safeEqual(signupCode, expected)) {
    throw new InputError("That partner code is not right.");
  }

  const passwordHash = await hashPassword(password);
  const seats = await c.get("db").prepare("SELECT COUNT(*) AS n FROM users").first<{ n: number }>();
  if (Number(seats?.n ?? 0) >= MAX_PARTNERS) {
    throw new InputError("All 5 partner seats are taken.", 403);
  }

  const id = crypto.randomUUID();
  const createdAt = new Date().toISOString();
  try {
    await c.get("db").prepare("INSERT INTO users (id, name, email, password_hash, created_at) VALUES (?, ?, ?, ?, ?)")
      .bind(id, name, email, passwordHash, createdAt)
      .run();
  } catch (error) {
    if (isUnique(error)) throw new InputError("An account with that email already exists.", 409);
    throw error;
  }

  await startSession(c, id, deviceOf(c, input.app === true));
  return c.json({ user: { id, name, email } });
});

app.post("/api/auth/login", async (c) => {
  const input = await jsonObject(c.req.raw);
  const email = emailOf(input.email);
  const password = passwordOf(input.password);
  const network = networkOf(c);
  const loginKey = `login:${email}|${network}`;
  const networkKey = `net:${network}`;
  await refuseIfLocked(c.get("db"), [loginKey, networkKey]);
  const row = await c.get("db").prepare("SELECT id, name, email, password_hash, avatar_key, settings FROM users WHERE email = ?")
    .bind(email)
    .first<{ id: string; name: string; email: string; password_hash: string; avatar_key: string | null; settings: string | null }>();
  if (!row || !(await verifyPassword(password, row.password_hash))) {
    await noteFailure(c.get("db"), loginKey, LOGIN_LIMIT);
    await noteFailure(c.get("db"), networkKey, NETWORK_LIMIT);
    throw new InputError("That email and password do not match.", 401);
  }
  await clearAttempts(c.get("db"), loginKey);
  const device = deviceOf(c, input.app === true);
  await startSession(c, row.id, device);
  notifySignIn(c, row.id, "in", `${device.device} · ${device.browser}`);
  return c.json({ user: { id: row.id, name: row.name, email: row.email, avatar: avatarOf(row.avatar_key), settings: parseSettings(row.settings) } });
});

app.post("/api/auth/logout", async (c) => {
  const input = await c.req.json<{ idle?: unknown }>().catch(() => ({ idle: false }));
  const idle = input?.idle === true;
  const leaving = idle || !hadSession(c) ? null : await c.get("db")
    .prepare("SELECT s.user_id, d.device, d.browser FROM sessions s LEFT JOIN sign_ins d ON d.session_id = s.id WHERE s.token_hash = ? AND s.expires_at > ?")
    .bind(await sessionHash(c), new Date().toISOString())
    .first<{ user_id: string; device: string | null; browser: string | null }>();
  await endSession(c, idle);
  if (leaving) notifySignIn(c, leaving.user_id, "out", leaving.device ? `${leaving.device} · ${leaving.browser}` : "");
  return c.json({ ok: true });
});

app.get("/api/auth/check", (c) => c.json({ ok: true }));

app.post("/api/auth/active", async (c) => {
  await extendSession(c);
  return c.json({ ok: true });
});

app.post("/api/auth/password", async (c) => {
  const user = c.get("user");
  const input = await jsonObject(c.req.raw);
  const currentPassword = passwordOf(input.currentPassword);
  const nextPassword = passwordOf(input.newPassword);
  const row = await c.get("db").prepare("SELECT password_hash FROM users WHERE id = ?")
    .bind(user.id)
    .first<{ password_hash: string }>();
  if (!row || !(await verifyPassword(currentPassword, row.password_hash))) {
    throw new InputError("The current password does not match.");
  }
  await c.get("db").prepare("UPDATE users SET password_hash = ? WHERE id = ?")
    .bind(await hashPassword(nextPassword), user.id)
    .run();
  return c.json({ ok: true });
});

app.get("/api/summary", async (c) => {
  const db = c.get("db");
  const attentionPromise = attentionItems(db);
  const monthPromise = monthSnapshot(db);
  const [investedRes, expensesRes, revenueRes, categoryRes, investorRes, componentRes, countRes] = await db.batch([
    db.prepare("SELECT COALESCE(SUM(amount_cents), 0) AS total FROM investments"),
    db.prepare("SELECT COALESCE(SUM(amount_cents), 0) AS total FROM expenses"),
    db.prepare("SELECT COALESCE(SUM(amount_cents), 0) AS total FROM revenues"),
    db.prepare(
      `SELECT c.name AS name, COALESCE(SUM(e.amount_cents), 0) AS total_cents
       FROM expense_categories c
       LEFT JOIN expenses e ON e.category_id = c.id
       GROUP BY c.id
       HAVING COALESCE(SUM(e.amount_cents), 0) > 0
       ORDER BY total_cents DESC, c.name`,
    ),
    db.prepare(
      `SELECT investor_name AS name, SUM(amount_cents) AS total_cents
       FROM investments
       GROUP BY investor_name
       ORDER BY total_cents DESC, investor_name`,
    ),
    db.prepare(
      `SELECT c.name AS name, COALESCE(SUM(r.amount_cents), 0) AS total_cents
       FROM revenue_components c
       LEFT JOIN revenues r ON r.component_id = c.id
       GROUP BY c.id
       HAVING COALESCE(SUM(r.amount_cents), 0) > 0
       ORDER BY total_cents DESC, c.name`,
    ),
    db.prepare(
      `SELECT
         (SELECT COUNT(*) FROM users) AS partners,
         (SELECT COUNT(*) FROM expenses) AS expenses,
         (SELECT COUNT(*) FROM investments) AS investments,
         (SELECT COUNT(*) FROM revenues) AS revenues`,
    ),
  ]);

  const investedCents = totalOf(investedRes);
  const expensesCents = totalOf(expensesRes);
  const revenueCents = totalOf(revenueRes);
  const counts = (countRes.results[0] ?? {}) as Record<string, unknown>;
  const investors = groupsOf(investorRes);
  const [attention, thisMonth, billsDue, owed, settle, digest] = await Promise.all([
    attentionPromise,
    monthPromise,
    billsNeedingAction(db),
    capitalOwed(db),
    settleSnapshot(db),
    buildDigest(db, mondayOf(istToday())),
  ]);
  return c.json({
    billsDue,
    capitalOwed: owed,
    settle: { transfers: settle.transfers, paidOutCents: settle.paidOutCents, stillInStationCents: settle.stillInStationCents },
    digest: { weekStart: digest.weekStart, weekEnd: digest.weekEnd, totals: digest.totals, people: digest.people.slice(0, 5) },
    today: istToday(),
    investedCents,
    expensesCents,
    revenueCents,
    positionCents: investedCents + revenueCents - expensesCents,
    partnerCount: numberOf(counts.partners),
    partnerLimit: MAX_PARTNERS,
    expenseCount: numberOf(counts.expenses),
    investmentCount: numberOf(counts.investments),
    revenueCount: numberOf(counts.revenues),
    byCategory: groupsOf(categoryRes),
    byInvestor: investors,
    byComponent: groupsOf(componentRes),
    partnerPositions: partnerShares(investors, revenueCents - expensesCents),
    attention,
    thisMonth,
  });
});

app.get("/api/reports", async (c) => {
  const from = optionalDay(c.req.query("from"));
  const to = optionalDay(c.req.query("to"));
  if (from && to && from > to) throw new InputError("The start date is after the end date.");
  const [report, assets, taxRows, dayTypes, charging] = await Promise.all([
    buildReport(c.get("db"), from, to),
    assetTotals(c.get("db"), to ?? istToday()),
    c.get("db").prepare(
      `SELECT substr(e.spent_on, 1, 4) AS year, COALESCE(p.name, '') AS tag, SUM(e.amount_cents) AS total_cents, COUNT(*) AS n
       FROM expenses e
       LEFT JOIN payment_methods p ON p.id = e.payment_method_id
       GROUP BY year, tag ORDER BY year DESC, tag`,
    ).all<{ year: string; tag: string; total_cents: number; n: number }>(),
    c.get("db").prepare(
      `SELECT e.spent_on AS day, c.name AS name, SUM(e.amount_cents) AS total_cents, COUNT(*) AS n
       FROM expenses e JOIN expense_categories c ON c.id = e.category_id
       ${from || to ? `WHERE ${[from ? "e.spent_on >= ?" : "", to ? "e.spent_on <= ?" : ""].filter(Boolean).join(" AND ")}` : ""}
       GROUP BY e.spent_on, c.id`,
    )
      .bind(...[from, to].filter((value): value is string => Boolean(value)))
      .all<{ day: string; name: string; total_cents: number; n: number }>(),
    chargingStats(c.get("db"), from, to),
  ]);
  return c.json({
    ...report,
    assets,
    taxByYear: taxRows.results.map((row) => ({
      year: row.year,
      tag: row.tag,
      label: row.tag || "Not set",
      totalCents: numberOf(row.total_cents),
      count: numberOf(row.n),
    })),
    dayTypes: dayTypes.results.map((row) => ({ day: row.day, name: row.name, totalCents: numberOf(row.total_cents), count: numberOf(row.n) })),
    charging,
  });
});

app.get("/api/month-sheet", async (c) => {
  const requested = c.req.query("month");
  const month = requested ? parseMonth(requested) : istMonth();
  return c.json(await buildMonthSheet(c.get("db"), month));
});

app.put("/api/month-closes/:month", async (c) => {
  const month = parseMonth(c.req.param("month"));
  const input = await jsonObject(c.req.raw);
  if (typeof input.isClosed !== "boolean") throw new InputError("Choose whether the month is closed.");
  await setMonthClosed(c.get("db"), month, input.isClosed, c.get("user").name);
  return c.json({ month, isClosed: input.isClosed });
});

app.get("/api/logins", async (c) => {
  const me = c.get("user");
  const now = new Date().toISOString();
  const { results } = await c.get("db").prepare(
    `SELECT u.id, u.name,
            COALESCE(u.last_login_at, (SELECT MAX(s.created_at) FROM sessions s WHERE s.user_id = u.id)) AS last_login_at,
            (SELECT MAX(s.created_at) FROM sessions s WHERE s.user_id = u.id AND s.expires_at > ?) AS signed_in_at
     FROM users u
     ORDER BY u.name COLLATE NOCASE`,
  )
    .bind(now)
    .all<{ id: string; name: string; last_login_at: string | null; signed_in_at: string | null }>();
  const devices = await devicesFor(c, [me.id]);
  return c.json({
    people: results.map((row) => ({
      id: row.id,
      name: row.name,
      lastLoginAt: row.last_login_at,
      signedIn: Boolean(row.signed_in_at),
      devices: row.id === me.id ? devices.get(row.id) ?? [] : null,
    })),
  });
});

app.get("/api/activity", async (c) => {
  const from = optionalDay(c.req.query("from"));
  const to = optionalDay(c.req.query("to"));
  if (from && to && from > to) throw new InputError("The start date is after the end date.");
  const where: string[] = [];
  const binds: string[] = [];
  if (from) {
    where.push("created_at >= ?");
    binds.push(`${from}T00:00:00.000Z`);
  }
  if (to) {
    where.push("created_at <= ?");
    binds.push(`${to}T23:59:59.999Z`);
  }
  const sql = `SELECT id, entity_kind, entity_id, actor_name, action, detail, created_at FROM activity${where.length ? ` WHERE ${where.join(" AND ")}` : ""} ORDER BY created_at DESC LIMIT 40`;
  const statement = c.get("db").prepare(sql);
  const { results } = await (binds.length ? statement.bind(...binds) : statement).all<{
    id: string;
    entity_kind: "expense" | "investment" | "revenue";
    entity_id: string;
    actor_name: string;
    action: string;
    detail: string;
    created_at: string;
  }>();
  const page = { expense: "/books/expenses", investment: "/books/investments", revenue: "/books/revenue" } as const;
  return c.json({
    items: results.map((row) => ({
      id: row.id,
      actorName: row.actor_name,
      title: row.detail.split("\n")[0] || (row.action === "created" ? "Added an entry" : "Changed an entry"),
      link: `${page[row.entity_kind] ?? "/books/search"}?focus=${encodeURIComponent(row.entity_id)}`,
      at: row.created_at,
    })),
  });
});

app.get("/api/partners", async (c) => {
  const { results } = await c.get("db").prepare("SELECT id, name, avatar_key FROM users ORDER BY name COLLATE NOCASE").all<{
    id: string;
    name: string;
    avatar_key: string | null;
  }>();
  return c.json({ partners: results.map((row) => ({ id: row.id, name: row.name, avatar: avatarOf(row.avatar_key) })) });
});

app.get("/api/expenses", async (c) => {
  const from = optionalDay(c.req.query("from"));
  const to = optionalDay(c.req.query("to"));
  if (from && to && from > to) throw new InputError("The start date is after the end date.");
  const lite = c.req.query("lite") === "1";
  const where: string[] = [];
  const binds: string[] = [];
  if (from) {
    where.push("e.spent_on >= ?");
    binds.push(from);
  }
  if (to) {
    where.push("e.spent_on <= ?");
    binds.push(to);
  }
  const sql = `${EXPENSE_SELECT}${where.length ? ` WHERE ${where.join(" AND ")}` : ""} ORDER BY e.spent_on DESC, e.created_at DESC`;
  const statement = c.get("db").prepare(sql);
  const [entries, categories, paymentMethods, logs, closedMonths] = await Promise.all([
    (binds.length ? statement.bind(...binds) : statement).all<ExpenseRow>(),
    listCategories(c.get("db")),
    listPaymentMethods(c.get("db")),
    lite ? Promise.resolve(new Map<string, ActivityEntry[]>()) : logsByEntity(c.get("db"), "expense"),
    closedMonthList(c.get("db")),
  ]);
  return c.json({
    entries: entries.results.map((row) => expenseJson(row, logs.get(row.id) ?? [])),
    categories,
    paymentMethods,
    closedMonths,
  });
});

app.get("/api/expense-categories", async (c) => {
  return c.json({ categories: await listCategories(c.get("db")) });
});

app.post("/api/expense-categories", async (c) => {
  const input = await jsonObject(c.req.raw);
  const name = labelName(input.name, "expense type");
  const id = crypto.randomUUID();
  const next = await c.get("db").prepare("SELECT COALESCE(MAX(sort_order), 0) + 10 AS n FROM expense_categories").first<{ n: number }>();
  try {
    await c.get("db").prepare("INSERT INTO expense_categories (id, name, sort_order, created_at) VALUES (?, ?, ?, ?)")
      .bind(id, name, Number(next?.n ?? 10), new Date().toISOString())
      .run();
  } catch (error) {
    if (isUnique(error)) throw new InputError("That expense type already exists.", 409);
    throw error;
  }
  return c.json({ id, name, entryCount: 0 });
});

app.patch("/api/expense-categories/:id", async (c) => {
  const id = c.req.param("id");
  const existing = await c.get("db").prepare("SELECT id FROM expense_categories WHERE id = ?").bind(id).first();
  if (!existing) throw new InputError("That expense type is no longer here.", 404);
  const input = await jsonObject(c.req.raw);
  const name = labelName(input.name, "expense type");
  try {
    await c.get("db").prepare("UPDATE expense_categories SET name = ? WHERE id = ?").bind(name, id).run();
  } catch (error) {
    if (isUnique(error)) throw new InputError("That expense type already exists.", 409);
    throw error;
  }
  const used = await c.get("db").prepare("SELECT COUNT(*) AS n FROM expenses WHERE category_id = ?").bind(id).first<{ n: number }>();
  return c.json({ id, name, entryCount: Number(used?.n ?? 0) });
});

app.delete("/api/expense-categories/:id", async (c) => {
  const id = c.req.param("id");
  const used = await c.get("db").prepare("SELECT COUNT(*) AS n FROM expenses WHERE category_id = ?").bind(id).first<{ n: number }>();
  if (Number(used?.n ?? 0) > 0) throw new InputError("That type is used on an expense.");
  const count = await c.get("db").prepare("SELECT COUNT(*) AS n FROM expense_categories").first<{ n: number }>();
  if (Number(count?.n ?? 0) <= 1) throw new InputError("Keep at least one expense type.");
  const result = await c.get("db").prepare("DELETE FROM expense_categories WHERE id = ?").bind(id).run();
  if (!result.meta.changes) throw new InputError("That expense type is no longer here.", 404);
  return c.json({ ok: true });
});

app.get("/api/payment-methods", async (c) => {
  return c.json({ paymentMethods: await listPaymentMethods(c.get("db")) });
});

app.post("/api/payment-methods", async (c) => {
  const input = await jsonObject(c.req.raw);
  const name = labelName(input.name, "payment method");
  const id = crypto.randomUUID();
  const next = await c.get("db").prepare("SELECT COALESCE(MAX(sort_order), 0) + 10 AS n FROM payment_methods").first<{ n: number }>();
  try {
    await c.get("db").prepare("INSERT INTO payment_methods (id, name, sort_order, created_at) VALUES (?, ?, ?, ?)")
      .bind(id, name, Number(next?.n ?? 10), new Date().toISOString())
      .run();
  } catch (error) {
    if (isUnique(error)) throw new InputError("That payment method already exists.", 409);
    throw error;
  }
  return c.json({ id, name, entryCount: 0 });
});

app.patch("/api/payment-methods/:id", async (c) => {
  const id = c.req.param("id");
  const existing = await c.get("db").prepare("SELECT id FROM payment_methods WHERE id = ?").bind(id).first();
  if (!existing) throw new InputError("That payment method is no longer here.", 404);
  const input = await jsonObject(c.req.raw);
  const name = labelName(input.name, "payment method");
  try {
    await c.get("db").prepare("UPDATE payment_methods SET name = ? WHERE id = ?").bind(name, id).run();
  } catch (error) {
    if (isUnique(error)) throw new InputError("That payment method already exists.", 409);
    throw error;
  }
  const used = await c.get("db").prepare("SELECT COUNT(*) AS n FROM expenses WHERE payment_method_id = ?").bind(id).first<{ n: number }>();
  return c.json({ id, name, entryCount: Number(used?.n ?? 0) });
});

app.delete("/api/payment-methods/:id", async (c) => {
  const id = c.req.param("id");
  if (id === CARD_METHOD && (await c.get("db").prepare("SELECT 1 FROM credit_cards LIMIT 1").first())) {
    throw new InputError("Your credit cards use this payment method.");
  }
  const used = await c.get("db").prepare("SELECT COUNT(*) AS n FROM expenses WHERE payment_method_id = ?").bind(id).first<{ n: number }>();
  if (Number(used?.n ?? 0) > 0) throw new InputError("That method is used on an expense.");
  const count = await c.get("db").prepare("SELECT COUNT(*) AS n FROM payment_methods").first<{ n: number }>();
  if (Number(count?.n ?? 0) <= 1) throw new InputError("Keep at least one payment method.");
  const result = await c.get("db").prepare("DELETE FROM payment_methods WHERE id = ?").bind(id).run();
  if (!result.meta.changes) throw new InputError("That payment method is no longer here.", 404);
  return c.json({ ok: true });
});

app.post("/api/expenses/repeat", async (c) => {
  const input = await jsonObject(c.req.raw);
  const user = c.get("user");
  const created = await repeatLastMonthExpenses(c.get("db"), { id: user.id, name: user.name }, repeatIds(input.ids));
  return c.json({ created });
});

app.post("/api/expenses", async (c) => {
  const user = c.get("user");
  const input = await readExpense(c.get("db"), await jsonObject(c.req.raw));
  const id = crypto.randomUUID();
  await c.get("db").prepare(
    "INSERT INTO expenses (id, category_id, amount_cents, spent_on, note, entered_by, created_at, payment_method_id, account_id, spread_months, spread_from) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
  )
    .bind(id, input.categoryId, input.amountCents, input.spentOn, input.note, user.id, new Date().toISOString(), input.paymentMethodId, input.accountId, input.spread.months, input.spread.from)
    .run();
  const saved = await mustExpense(c.get("db"), id);
  await recordActivity(c.get("db"), {
    kind: "expense",
    entityId: id,
    actorName: user.name,
    action: "created",
    detail: createdDetail([
      { label: "Amount", value: rupees(numberOf(saved.amount_cents)) },
      { label: "Date", value: calendarDay(saved.spent_on) },
      { label: "Type", value: saved.category_name },
      { label: "Payment", value: saved.payment_method_name || "—" },
      { label: "Account", value: saved.account_name || "—" },
      { label: "Spread", value: spreadText(spreadOf(saved)) },
      { label: "Note", value: clip(saved.note) },
    ]),
  });
  notifyTransaction(c, "Expense added", `${user.name} added ${saved.category_name}`, `/books/expenses?focus=${id}`);
  return c.json(expenseJson(saved, await logsFor(c.get("db"), "expense", id)));
});

const QUICK_ADD_MAX = 50;

app.post("/api/expenses/bulk", async (c) => {
  const user = c.get("user");
  const body = await jsonObject(c.req.raw);
  const spentOn = day(body.spentOn, "date");
  const lines = Array.isArray(body.lines) ? body.lines : [];
  if (lines.length === 0) throw new InputError("Add at least one expense.");
  if (lines.length > QUICK_ADD_MAX) throw new InputError(`Add up to ${QUICK_ADD_MAX} expenses at a time.`);
  const ids: string[] = [];
  let totalCents = 0;
  for (const [index, raw] of lines.entries()) {
    try {
      const input = await readExpense(c.get("db"), { ...(raw as Record<string, unknown>), spentOn });
      const id = crypto.randomUUID();
      await c.get("db").prepare(
        "INSERT INTO expenses (id, category_id, amount_cents, spent_on, note, entered_by, created_at, payment_method_id, account_id, spread_months, spread_from) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, NULL)",
      )
        .bind(id, input.categoryId, input.amountCents, input.spentOn, input.note, user.id, new Date().toISOString(), input.paymentMethodId, input.accountId)
        .run();
      ids.push(id);
      totalCents += input.amountCents;
      await recordActivity(c.get("db"), {
        kind: "expense",
        entityId: id,
        actorName: user.name,
        action: "created",
        detail: createdDetail([
          { label: "Amount", value: rupees(input.amountCents) },
          { label: "Date", value: calendarDay(spentOn) },
        ]),
      });
    } catch (error) {
      if (error instanceof InputError) throw new InputError(`Line ${index + 1}: ${error.message}`);
      throw error;
    }
  }
  notifyTransaction(c, "Expenses added", `${user.name} added ${ids.length} ${ids.length === 1 ? "expense" : "expenses"}`, `/books/expenses`);
  return c.json({ ids, totalCents });
});

app.patch("/api/expenses/:id", async (c) => {
  const id = c.req.param("id");
  const before = await mustExpense(c.get("db"), id);
  assertExpenseUnlocked(before);
  const input = await readExpense(c.get("db"), await jsonObject(c.req.raw), before);
  await c.get("db").prepare("UPDATE expenses SET category_id = ?, amount_cents = ?, spent_on = ?, note = ?, vendor = NULL, payment_method_id = ?, account_id = ?, spread_months = ?, spread_from = ? WHERE id = ?")
    .bind(input.categoryId, input.amountCents, input.spentOn, input.note, input.paymentMethodId, input.accountId, input.spread.months, input.spread.from, id)
    .run();
  const saved = await mustExpense(c.get("db"), id);
  const detail = await withClosedMonth(
    c.get("db"),
    changeDetail([
      { label: "Amount", before: rupees(numberOf(before.amount_cents)), after: rupees(numberOf(saved.amount_cents)) },
      { label: "Date", before: calendarDay(before.spent_on), after: calendarDay(saved.spent_on) },
      { label: "Type", before: before.category_name, after: saved.category_name },
      { label: "Payment", before: before.payment_method_name || "—", after: saved.payment_method_name || "—" },
      { label: "Account", before: before.account_name || "—", after: saved.account_name || "—" },
      { label: "Spread", before: spreadText(spreadOf(before)), after: spreadText(spreadOf(saved)) },
      { label: "Note", before: clip(before.note), after: clip(saved.note) },
    ]),
    [before.spent_on, saved.spent_on],
  );
  if (detail) {
    await recordActivity(c.get("db"), { kind: "expense", entityId: id, actorName: c.get("user").name, action: "updated", detail });
    notifyTransaction(c, "Expense changed", `${c.get("user").name} changed ${saved.category_name}`, `/books/expenses?focus=${id}`, true);
  }
  return c.json(expenseJson(saved, await logsFor(c.get("db"), "expense", id)));
});

app.post("/api/expenses/:id/lock", async (c) => {
  const id = c.req.param("id");
  const before = await mustExpense(c.get("db"), id);
  if (Number(before.locked) === 1) {
    return c.json(expenseJson(before, await logsFor(c.get("db"), "expense", id)));
  }
  await c.get("db").prepare("UPDATE expenses SET locked = 1 WHERE id = ?").bind(id).run();
  const saved = await mustExpense(c.get("db"), id);
  await recordActivity(c.get("db"), {
    kind: "expense",
    entityId: id,
    actorName: c.get("user").name,
    action: "updated",
    detail: "Locked",
  });
  return c.json(expenseJson(saved, await logsFor(c.get("db"), "expense", id)));
});

app.post("/api/expenses/:id/review-notes", async (c) => {
  const id = c.req.param("id");
  const input = await jsonObject(c.req.raw);
  await addReviewNote(c.get("db"), c.get("user").name, "expense", "expenses", id, reviewNote(input.note), "That expense is no longer here.");
  notifyReview(c, "Review note", `${c.get("user").name} left a review note on an expense`, `/books/expenses?focus=${id}`);
  return c.json(expenseJson(await mustExpense(c.get("db"), id), await logsFor(c.get("db"), "expense", id)));
});

app.patch("/api/expenses/:id/review", async (c) => {
  const id = c.req.param("id");
  const input = await jsonObject(c.req.raw);
  const note = optionalReviewNote(input.note);
  if (note) await addReviewNote(c.get("db"), c.get("user").name, "expense", "expenses", id, note, "That expense is no longer here.");
  await setReviewFlag(c.get("db"), c.get("user").name, "expense", "expenses", id, reviewChoice(input.needsReview), "That expense is no longer here.");
  if (note || reviewChoice(input.needsReview)) notifyReview(c, "Review updated", `${c.get("user").name} asked for a look at an expense`, `/books/expenses?focus=${id}`);
  return c.json(expenseJson(await mustExpense(c.get("db"), id), await logsFor(c.get("db"), "expense", id)));
});

app.post("/api/expenses/:id/receipt", async (c) => {
  assertExpenseUnlocked(await mustExpense(c.get("db"), c.req.param("id")));
  return storeReceipt(c, expenseReceipts);
});
app.get("/api/expenses/:id/receipt", (c) => openReceipt(c, expenseReceipts));
app.delete("/api/expenses/:id/receipt", async (c) => {
  assertExpenseUnlocked(await mustExpense(c.get("db"), c.req.param("id")));
  return clearReceipt(c, expenseReceipts);
});

app.get("/api/investments", async (c) => {
  const [entries, partners, logs, closedMonths] = await Promise.all([
    c.get("db").prepare(`${INVESTMENT_SELECT} ORDER BY i.invested_on DESC, i.created_at DESC`).all<InvestmentRow>(),
    c.get("db").prepare("SELECT id, name FROM users ORDER BY name COLLATE NOCASE").all<{ id: string; name: string }>(),
    logsByEntity(c.get("db"), "investment"),
    closedMonthList(c.get("db")),
  ]);
  return c.json({
    entries: entries.results.map((row) => investmentJson(row, logs.get(row.id) ?? [])),
    partners: partners.results,
    closedMonths,
  });
});

app.post("/api/investments", async (c) => {
  const user = c.get("user");
  const input = await readInvestment(c.get("db"), await jsonObject(c.req.raw));
  const id = crypto.randomUUID();
  await c.get("db").prepare(
    `INSERT INTO investments (id, investor_name, investor_user_id, amount_cents, invested_on, note, entered_by, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  )
    .bind(id, input.investorName, input.investorUserId, input.amountCents, input.investedOn, input.note, user.id, new Date().toISOString())
    .run();
  const saved = await mustInvestment(c.get("db"), id);
  await recordActivity(c.get("db"), {
    kind: "investment",
    entityId: id,
    actorName: user.name,
    action: "created",
    detail: createdDetail([
      { label: "Amount", value: rupees(numberOf(saved.amount_cents)) },
      { label: "Date", value: calendarDay(saved.invested_on) },
      { label: "Investor", value: saved.investor_name },
      { label: "Note", value: clip(saved.note) },
    ]),
  });
  return c.json(investmentJson(saved, await logsFor(c.get("db"), "investment", id)));
});

app.patch("/api/investments/:id", async (c) => {
  const id = c.req.param("id");
  const before = await mustInvestment(c.get("db"), id);
  assertInvestmentUnlocked(before);
  const input = await readInvestment(c.get("db"), await jsonObject(c.req.raw));
  await c.get("db").prepare(
    "UPDATE investments SET investor_name = ?, investor_user_id = ?, amount_cents = ?, invested_on = ?, note = ? WHERE id = ?",
  )
    .bind(input.investorName, input.investorUserId, input.amountCents, input.investedOn, input.note, id)
    .run();
  const saved = await mustInvestment(c.get("db"), id);
  const detail = await withClosedMonth(
    c.get("db"),
    changeDetail([
      { label: "Amount", before: rupees(numberOf(before.amount_cents)), after: rupees(numberOf(saved.amount_cents)) },
      { label: "Date", before: calendarDay(before.invested_on), after: calendarDay(saved.invested_on) },
      { label: "Investor", before: before.investor_name, after: saved.investor_name },
      { label: "Note", before: clip(before.note), after: clip(saved.note) },
    ]),
    [before.invested_on, saved.invested_on],
  );
  if (detail) {
    await recordActivity(c.get("db"), { kind: "investment", entityId: id, actorName: c.get("user").name, action: "updated", detail });
  }
  return c.json(investmentJson(saved, await logsFor(c.get("db"), "investment", id)));
});

app.post("/api/investments/:id/lock", async (c) => {
  const id = c.req.param("id");
  const before = await mustInvestment(c.get("db"), id);
  if (Number(before.locked) === 1) {
    return c.json(investmentJson(before, await logsFor(c.get("db"), "investment", id)));
  }
  await c.get("db").prepare("UPDATE investments SET locked = 1 WHERE id = ?").bind(id).run();
  const saved = await mustInvestment(c.get("db"), id);
  await recordActivity(c.get("db"), {
    kind: "investment",
    entityId: id,
    actorName: c.get("user").name,
    action: "updated",
    detail: "Locked",
  });
  return c.json(investmentJson(saved, await logsFor(c.get("db"), "investment", id)));
});

app.post("/api/investments/:id/review-notes", async (c) => {
  const id = c.req.param("id");
  const input = await jsonObject(c.req.raw);
  await addReviewNote(c.get("db"), c.get("user").name, "investment", "investments", id, reviewNote(input.note), "That investment is no longer here.");
  return c.json(investmentJson(await mustInvestment(c.get("db"), id), await logsFor(c.get("db"), "investment", id)));
});

app.patch("/api/investments/:id/review", async (c) => {
  const id = c.req.param("id");
  const input = await jsonObject(c.req.raw);
  const note = optionalReviewNote(input.note);
  if (note) await addReviewNote(c.get("db"), c.get("user").name, "investment", "investments", id, note, "That investment is no longer here.");
  await setReviewFlag(c.get("db"), c.get("user").name, "investment", "investments", id, reviewChoice(input.needsReview), "That investment is no longer here.");
  return c.json(investmentJson(await mustInvestment(c.get("db"), id), await logsFor(c.get("db"), "investment", id)));
});

app.post("/api/investments/:id/receipt", async (c) => {
  assertInvestmentUnlocked(await mustInvestment(c.get("db"), c.req.param("id")));
  return storeReceipt(c, investmentReceipts);
});
app.get("/api/investments/:id/receipt", (c) => openReceipt(c, investmentReceipts));
app.delete("/api/investments/:id/receipt", async (c) => {
  assertInvestmentUnlocked(await mustInvestment(c.get("db"), c.req.param("id")));
  return clearReceipt(c, investmentReceipts);
});

app.get("/api/revenues", async (c) => {
  const from = optionalDay(c.req.query("from"));
  const to = optionalDay(c.req.query("to"));
  if (from && to && from > to) throw new InputError("The start date is after the end date.");
  const lite = c.req.query("lite") === "1";
  const where: string[] = [];
  const binds: string[] = [];
  if (from) {
    where.push("r.received_on >= ?");
    binds.push(from);
  }
  if (to) {
    where.push("r.received_on <= ?");
    binds.push(to);
  }
  const sql = `${REVENUE_SELECT}${where.length ? ` WHERE ${where.join(" AND ")}` : ""} ORDER BY r.received_on DESC, r.created_at DESC`;
  const statement = c.get("db").prepare(sql);
  const [entries, components, paymentMethods, logs, closedMonths] = await Promise.all([
    (binds.length ? statement.bind(...binds) : statement).all<RevenueRow>(),
    listComponents(c.get("db")),
    listPaymentMethods(c.get("db")),
    lite ? Promise.resolve(new Map<string, ActivityEntry[]>()) : logsByEntity(c.get("db"), "revenue"),
    closedMonthList(c.get("db")),
  ]);
  return c.json({
    entries: entries.results.map((row) => revenueJson(row, logs.get(row.id) ?? [])),
    components,
    paymentMethods,
    closedMonths,
  });
});

app.get("/api/revenue-components", async (c) => {
  return c.json({ components: await listComponents(c.get("db")) });
});

app.post("/api/revenue-components", async (c) => {
  const input = await jsonObject(c.req.raw);
  const name = labelName(input.name, "revenue component");
  const id = crypto.randomUUID();
  const next = await c.get("db").prepare("SELECT COALESCE(MAX(sort_order), 0) + 10 AS n FROM revenue_components").first<{ n: number }>();
  try {
    await c.get("db").prepare("INSERT INTO revenue_components (id, name, sort_order, created_at) VALUES (?, ?, ?, ?)")
      .bind(id, name, Number(next?.n ?? 10), new Date().toISOString())
      .run();
  } catch (error) {
    if (isUnique(error)) throw new InputError("That revenue component already exists.", 409);
    throw error;
  }
  return c.json({ id, name, entryCount: 0 });
});

app.patch("/api/revenue-components/:id", async (c) => {
  const id = c.req.param("id");
  const existing = await c.get("db").prepare("SELECT id FROM revenue_components WHERE id = ?").bind(id).first();
  if (!existing) throw new InputError("That revenue component is no longer here.", 404);
  const input = await jsonObject(c.req.raw);
  const name = labelName(input.name, "revenue component");
  try {
    await c.get("db").prepare("UPDATE revenue_components SET name = ? WHERE id = ?").bind(name, id).run();
  } catch (error) {
    if (isUnique(error)) throw new InputError("That revenue component already exists.", 409);
    throw error;
  }
  const used = await c.get("db").prepare("SELECT COUNT(*) AS n FROM revenues WHERE component_id = ?").bind(id).first<{ n: number }>();
  return c.json({ id, name, entryCount: Number(used?.n ?? 0) });
});

app.delete("/api/revenue-components/:id", async (c) => {
  const id = c.req.param("id");
  const used = await c.get("db").prepare("SELECT COUNT(*) AS n FROM revenues WHERE component_id = ?").bind(id).first<{ n: number }>();
  if (Number(used?.n ?? 0) > 0) throw new InputError("That component is used on a revenue entry.");
  const count = await c.get("db").prepare("SELECT COUNT(*) AS n FROM revenue_components").first<{ n: number }>();
  if (Number(count?.n ?? 0) <= 1) throw new InputError("Keep at least one revenue component.");
  const result = await c.get("db").prepare("DELETE FROM revenue_components WHERE id = ?").bind(id).run();
  if (!result.meta.changes) throw new InputError("That revenue component is no longer here.", 404);
  return c.json({ ok: true });
});

app.post("/api/revenues", async (c) => {
  const user = c.get("user");
  const input = await readRevenue(c.get("db"), await jsonObject(c.req.raw));
  const id = crypto.randomUUID();
  await c.get("db").prepare(
    "INSERT INTO revenues (id, component_id, amount_cents, received_on, note, entered_by, created_at, payment_method_id, account_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
  )
    .bind(id, input.componentId, input.amountCents, input.receivedOn, input.note, user.id, new Date().toISOString(), input.paymentMethodId, input.accountId)
    .run();
  const saved = await mustRevenue(c.get("db"), id);
  await recordActivity(c.get("db"), {
    kind: "revenue",
    entityId: id,
    actorName: user.name,
    action: "created",
    detail: createdDetail([
      { label: "Amount", value: rupees(numberOf(saved.amount_cents)) },
      { label: "Date", value: calendarDay(saved.received_on) },
      { label: "Component", value: saved.component_name },
      { label: "Account", value: saved.account_name || "—" },
      { label: "Note", value: clip(saved.note) },
    ]),
  });
  notifyTransaction(c, "Income added", `${user.name} added ${saved.component_name}`, `/books/revenue?focus=${id}`);
  return c.json(revenueJson(saved, await logsFor(c.get("db"), "revenue", id)));
});

app.patch("/api/revenues/:id", async (c) => {
  const id = c.req.param("id");
  const before = await mustRevenue(c.get("db"), id);
  assertRevenueUnlocked(before);
  const input = await readRevenue(c.get("db"), await jsonObject(c.req.raw));
  await c.get("db").prepare("UPDATE revenues SET component_id = ?, amount_cents = ?, received_on = ?, note = ?, payment_method_id = ?, account_id = ? WHERE id = ?")
    .bind(input.componentId, input.amountCents, input.receivedOn, input.note, input.paymentMethodId, input.accountId, id)
    .run();
  const saved = await mustRevenue(c.get("db"), id);
  const detail = await withClosedMonth(
    c.get("db"),
    changeDetail([
      { label: "Amount", before: rupees(numberOf(before.amount_cents)), after: rupees(numberOf(saved.amount_cents)) },
      { label: "Date", before: calendarDay(before.received_on), after: calendarDay(saved.received_on) },
      { label: "Component", before: before.component_name, after: saved.component_name },
      { label: "Received as", before: before.payment_method_name || "Bank", after: saved.payment_method_name || "Bank" },
      { label: "Account", before: before.account_name || "—", after: saved.account_name || "—" },
      { label: "Note", before: clip(before.note), after: clip(saved.note) },
    ]),
    [before.received_on, saved.received_on],
  );
  if (detail) {
    await recordActivity(c.get("db"), { kind: "revenue", entityId: id, actorName: c.get("user").name, action: "updated", detail });
    notifyTransaction(c, "Income changed", `${c.get("user").name} changed ${saved.component_name}`, `/books/revenue?focus=${id}`, true);
  }
  return c.json(revenueJson(saved, await logsFor(c.get("db"), "revenue", id)));
});

app.post("/api/revenues/:id/lock", async (c) => {
  const id = c.req.param("id");
  const before = await mustRevenue(c.get("db"), id);
  if (Number(before.locked) === 1) {
    return c.json(revenueJson(before, await logsFor(c.get("db"), "revenue", id)));
  }
  await c.get("db").prepare("UPDATE revenues SET locked = 1 WHERE id = ?").bind(id).run();
  const saved = await mustRevenue(c.get("db"), id);
  await recordActivity(c.get("db"), {
    kind: "revenue",
    entityId: id,
    actorName: c.get("user").name,
    action: "updated",
    detail: "Locked",
  });
  return c.json(revenueJson(saved, await logsFor(c.get("db"), "revenue", id)));
});

app.post("/api/revenues/:id/review-notes", async (c) => {
  const id = c.req.param("id");
  const input = await jsonObject(c.req.raw);
  await addReviewNote(c.get("db"), c.get("user").name, "revenue", "revenues", id, reviewNote(input.note), "That revenue entry is no longer here.");
  notifyReview(c, "Review note", `${c.get("user").name} left a review note on income`, `/books/revenue?focus=${id}`);
  return c.json(revenueJson(await mustRevenue(c.get("db"), id), await logsFor(c.get("db"), "revenue", id)));
});

app.patch("/api/revenues/:id/review", async (c) => {
  const id = c.req.param("id");
  const input = await jsonObject(c.req.raw);
  const note = optionalReviewNote(input.note);
  if (note) await addReviewNote(c.get("db"), c.get("user").name, "revenue", "revenues", id, note, "That revenue entry is no longer here.");
  await setReviewFlag(c.get("db"), c.get("user").name, "revenue", "revenues", id, reviewChoice(input.needsReview), "That revenue entry is no longer here.");
  if (note || reviewChoice(input.needsReview)) notifyReview(c, "Review updated", `${c.get("user").name} asked for a look at income`, `/books/revenue?focus=${id}`);
  return c.json(revenueJson(await mustRevenue(c.get("db"), id), await logsFor(c.get("db"), "revenue", id)));
});

registerBooks(app);
registerMoney(app);
registerStation(app);
registerReceivables(app);
registerAccounts(app);
registerCards(app);
registerCash(app);
registerFunds(app);
registerPocket(app);
registerUndo(app);
registerPayables(app);
registerDocuments(app);
registerReminders(app, notifySharedReminder);
registerPush(app);
registerDevices(app);

app.all("/api/*", (c) => c.json({ error: "Not found" }, 404));

export default {
  fetch: app.fetch,
  scheduled: (event: ScheduledController, env: Env) => sendDailyReminders(env.DB, event.scheduledTime),
};

const EXPENSE_SELECT = `SELECT e.id, e.amount_cents, e.spent_on, e.note, e.category_id, c.name AS category_name,
  e.payment_method_id, pm.name AS payment_method_name, ${entryAccountSql("e", "pm")} AS account_id, acct.name AS account_name,
  u.name AS entered_by_name, e.created_at, ${receiptColumnsSql("e", "expense")}, e.needs_review, e.vendor, e.locked,
  e.spread_months, e.spread_from
  FROM expenses e
  JOIN expense_categories c ON c.id = e.category_id
  LEFT JOIN payment_methods pm ON pm.id = e.payment_method_id
  LEFT JOIN accounts acct ON acct.id = ${entryAccountSql("e", "pm")}
  JOIN users u ON u.id = e.entered_by`;

const INVESTMENT_SELECT = `SELECT i.id, i.amount_cents, i.invested_on, i.note, i.investor_name, i.investor_user_id,
  u.name AS entered_by_name, i.created_at, ${receiptColumnsSql("i", "investment")}, i.needs_review, i.locked
  FROM investments i
  JOIN users u ON u.id = i.entered_by`;

const REVENUE_SELECT = `SELECT r.id, r.amount_cents, r.received_on, r.note, r.component_id, c.name AS component_name,
  r.payment_method_id, pm.name AS payment_method_name, ${entryAccountSql("r", "pm")} AS account_id, acct.name AS account_name,
  u.name AS entered_by_name, r.created_at, r.needs_review, r.locked
  FROM revenues r
  JOIN revenue_components c ON c.id = r.component_id
  JOIN users u ON u.id = r.entered_by
  LEFT JOIN payment_methods pm ON pm.id = r.payment_method_id
  LEFT JOIN accounts acct ON acct.id = ${entryAccountSql("r", "pm")}`;

type ExpenseRow = ReceiptColumns & {
  id: string;
  amount_cents: number;
  spent_on: string;
  note: string;
  category_id: string;
  category_name: string;
  entered_by_name: string;
  created_at: string;
  needs_review: number;
  vendor: string | null;
  payment_method_id: string | null;
  payment_method_name: string | null;
  account_id: string;
  account_name: string | null;
  locked: number;
  spread_months: number | null;
  spread_from: string | null;
};

function assertExpenseUnlocked(row: ExpenseRow) {
  if (Number(row.locked) === 1) throw new InputError("That expense is locked and cannot be changed.");
}

type InvestmentRow = ReceiptColumns & {
  id: string;
  amount_cents: number;
  invested_on: string;
  note: string;
  investor_name: string;
  investor_user_id: string | null;
  entered_by_name: string;
  created_at: string;
  needs_review: number;
  locked: number;
};

function assertInvestmentUnlocked(row: InvestmentRow) {
  if (Number(row.locked) === 1) throw new InputError("That investment is locked and cannot be changed.");
}

type RevenueRow = {
  id: string;
  amount_cents: number;
  received_on: string;
  note: string;
  component_id: string;
  component_name: string;
  payment_method_id: string | null;
  payment_method_name: string | null;
  account_id: string;
  account_name: string | null;
  entered_by_name: string;
  created_at: string;
  needs_review: number;
  locked: number;
};

function assertRevenueUnlocked(row: RevenueRow) {
  if (Number(row.locked) === 1) throw new InputError("That revenue is locked and cannot be changed.");
}

type NamedRow = { id: string; name: string; entry_count: number };

function reviewChoice(value: unknown): boolean {
  if (typeof value !== "boolean") throw new InputError("Choose whether this entry needs review.");
  return value;
}

function reviewNote(value: unknown): string {
  if (typeof value !== "string") throw new InputError("Write a note.");
  const text = value.trim();
  if (text.length < 2) throw new InputError("Write a note of at least 2 characters.");
  if (text.length > 500) throw new InputError("Keep the note under 500 characters.");
  return text;
}

function optionalReviewNote(value: unknown): string | null {
  if (typeof value !== "string" || value.trim() === "") return null;
  return reviewNote(value);
}

async function entryStamp(
  db: BookDb,
  table: "expenses" | "investments" | "revenues",
  id: string,
  missing: string,
): Promise<{ flagged: number; day: string }> {
  const column = table === "expenses" ? "spent_on" : table === "investments" ? "invested_on" : "received_on";
  const existing = await db
    .prepare(`SELECT needs_review AS flagged, ${column} AS day FROM ${table} WHERE id = ?`)
    .bind(id)
    .first<{ flagged: number; day: string }>();
  if (!existing) throw new InputError(missing, 404);
  return existing;
}

async function addReviewNote(
  db: BookDb,
  actorName: string,
  kind: "expense" | "investment" | "revenue",
  table: "expenses" | "investments" | "revenues",
  id: string,
  note: string,
  missing: string,
) {
  const existing = await entryStamp(db, table, id, missing);
  if (Number(existing.flagged) !== 1) {
    await db.prepare(`UPDATE ${table} SET needs_review = 1 WHERE id = ?`).bind(id).run();
    const detail = await withClosedMonth(db, "Review: Clear → Needs review", [existing.day]);
    if (detail) await recordActivity(db, { kind, entityId: id, actorName, action: "updated", detail });
  }
  const noteDetail = await withClosedMonth(db, `Note: ${note}`, [existing.day]);
  if (noteDetail) await recordActivity(db, { kind, entityId: id, actorName, action: "updated", detail: noteDetail });
}

async function setReviewFlag(
  db: BookDb,
  actorName: string,
  kind: "expense" | "investment" | "revenue",
  table: "expenses" | "investments" | "revenues",
  id: string,
  needsReview: boolean,
  missing: string,
) {
  const existing = await entryStamp(db, table, id, missing);
  const before = Number(existing.flagged) === 1;
  if (before === needsReview) return;
  await db.prepare(`UPDATE ${table} SET needs_review = ? WHERE id = ?`).bind(needsReview ? 1 : 0, id).run();
  const detail = await withClosedMonth(
    db,
    changeDetail([{ label: "Review", before: before ? "Needs review" : "Clear", after: needsReview ? "Needs review" : "Clear" }]),
    [existing.day],
  );
  if (detail) await recordActivity(db, { kind, entityId: id, actorName, action: "updated", detail });
}

function numberOf(value: unknown): number {
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) ? parsed : 0;
}

function totalOf(result: { results: unknown[] }): number {
  const row = result.results[0] as { total?: unknown } | undefined;
  return numberOf(row?.total);
}

function groupsOf(result: { results: unknown[] }): { name: string; totalCents: number }[] {
  return result.results.map((item) => {
    const row = item as { name?: unknown; total_cents?: unknown };
    return { name: String(row.name ?? ""), totalCents: numberOf(row.total_cents) };
  });
}

function expenseJson(row: ExpenseRow, log: ActivityEntry[] = []) {
  return {
    id: row.id,
    amountCents: numberOf(row.amount_cents),
    spentOn: row.spent_on,
    note: row.note,
    categoryId: row.category_id,
    categoryName: row.category_name,
    enteredByName: row.entered_by_name,
    createdAt: row.created_at,
    receiptName: row.receipt_name,
    receiptType: row.receipt_type,
    receiptSize: row.receipt_size == null ? null : numberOf(row.receipt_size),
    receipts: receiptsOf(row),
    needsReview: Number(row.needs_review) === 1,
    paymentMethodId: row.payment_method_id ?? null,
    paymentMethodName: row.payment_method_name ?? "",
    accountId: row.account_id,
    accountName: row.account_name ?? "",
    locked: Number(row.locked) === 1,
    spreadMonths: spreadOf(row).months,
    spreadFrom: spreadOf(row).from,
    log,
  };
}

type ReceiptFile = {
  name: string;
  type: string;
  size: number;
  arrayBuffer(): Promise<ArrayBuffer>;
};

type ReceiptBook = {
  table: "expenses" | "investments";
  kind: "expense" | "investment";
  missing: string;
  empty: string;
  folder: string;
  dateColumn: "spent_on" | "invested_on";
};

const expenseReceipts: ReceiptBook = {
  table: "expenses",
  kind: "expense",
  missing: "That expense is no longer here.",
  empty: "That expense has no receipt.",
  folder: "receipts",
  dateColumn: "spent_on",
};

const investmentReceipts: ReceiptBook = {
  table: "investments",
  kind: "investment",
  missing: "That investment is no longer here.",
  empty: "That investment has no receipt.",
  folder: "receipts/investments",
  dateColumn: "invested_on",
};

async function storeReceipt(c: Context<AppEnv>, book: ReceiptBook) {
  const id = c.req.param("id");
  if (!id) throw new InputError(book.missing, 404);
  const db = c.get("db");
  const current = await db.prepare(`SELECT id, receipt_key, receipt_name, ${book.dateColumn} AS day FROM ${book.table} WHERE id = ?`)
    .bind(id)
    .first<{ id: string; receipt_key: string | null; receipt_name: string | null; day: string }>();
  if (!current) throw new InputError(book.missing, 404);
  const form = await c.req.formData();
  const file = receiptFile(form.get("file"));
  if (!file || file.size < 1) throw new InputError("Choose a receipt file.");
  if (file.size > 5 * 1024 * 1024) throw new InputError("Receipts must be 5 MB or smaller.");
  const allowed = new Set(["image/jpeg", "image/png", "image/webp", "application/pdf"]);
  if (!allowed.has(file.type)) throw new InputError("Use a JPG, PNG, WEBP, or PDF receipt.");
  const full = `Up to ${MAX_RECEIPTS} receipts fit on one ${book.kind}.`;
  if (current.receipt_key && (await extraReceiptsOf(db, book.kind, id)).length + 1 >= MAX_RECEIPTS) throw new InputError(full);
  const fileId = crypto.randomUUID();
  const key = `${book.folder}/${id}/${fileId}`;
  const receiptName = file.name.slice(0, 180);
  await c.env.RECEIPTS.put(key, await file.arrayBuffer(), { httpMetadata: { contentType: file.type } });
  try {
    const first = await db.prepare(
      `UPDATE ${book.table} SET receipt_key = ?, receipt_name = ?, receipt_type = ?, receipt_size = ?
       WHERE id = ? AND (receipt_key IS NULL OR receipt_key = '')`,
    )
      .bind(key, receiptName, file.type, file.size, id)
      .run();
    if (!first.meta.changes) {
      const added = await db.prepare(
        `INSERT INTO extra_receipts (id, entity_kind, entity_id, file_key, file_name, file_type, file_size, created_at)
         SELECT ?, ?, ?, ?, ?, ?, ?, ?
         WHERE (SELECT COUNT(*) FROM extra_receipts WHERE entity_kind = ? AND entity_id = ?) < ?`,
      )
        .bind(fileId, book.kind, id, key, receiptName, file.type, file.size, new Date().toISOString(), book.kind, id, MAX_RECEIPTS - 1)
        .run();
      if (!added.meta.changes) throw new InputError(full);
    }
  } catch (error) {
    await c.env.RECEIPTS.delete(key);
    throw error;
  }
  const base = current.receipt_key ? `Receipt: added ${receiptName}` : changeDetail([{ label: "Receipt", before: "—", after: receiptName }]);
  const detail = await withClosedMonth(db, base, [current.day]);
  if (detail) {
    await recordActivity(db, { kind: book.kind, entityId: id, actorName: c.get("user").name, action: "updated", detail });
  }
  return c.json({ id: fileId, receiptName, receiptType: file.type, receiptSize: file.size });
}

async function openReceipt(c: Context<AppEnv>, book: ReceiptBook) {
  const id = c.req.param("id");
  if (!id) throw new InputError(book.missing, 404);
  const db = c.get("db");
  const row = await db.prepare(`SELECT receipt_key, receipt_name, receipt_type FROM ${book.table} WHERE id = ?`)
    .bind(id)
    .first<{ receipt_key: string | null; receipt_name: string | null; receipt_type: string | null }>();
  if (!row?.receipt_key) throw new InputError(book.empty, 404);
  let file = { key: row.receipt_key, name: row.receipt_name, type: row.receipt_type };
  const wanted = c.req.query("file");
  if (wanted && wanted !== receiptIdOf(row.receipt_key)) {
    const extra = (await extraReceiptsOf(db, book.kind, id)).find((item) => item.id === wanted);
    if (!extra) throw new InputError("That receipt is no longer here.", 404);
    file = { key: extra.file_key, name: extra.file_name, type: extra.file_type };
  }
  const object = await c.env.RECEIPTS.get(file.key);
  if (!object) throw new InputError("That receipt file is missing.", 404);
  const filename = (file.name ?? "receipt").replace(/[^\w.\- ()]+/g, "_").slice(0, 120);
  return new Response(object.body, {
    headers: {
      "Content-Type": file.type || object.httpMetadata?.contentType || "application/octet-stream",
      "Content-Disposition": `inline; filename="${filename}"`,
      "Cache-Control": "private, max-age=3600",
    },
  });
}

async function clearReceipt(c: Context<AppEnv>, book: ReceiptBook) {
  const id = c.req.param("id");
  if (!id) throw new InputError(book.missing, 404);
  const db = c.get("db");
  const row = await db.prepare(`SELECT receipt_key, receipt_name, ${book.dateColumn} AS day FROM ${book.table} WHERE id = ?`)
    .bind(id)
    .first<{ receipt_key: string | null; receipt_name: string | null; day: string }>();
  if (!row) throw new InputError(book.missing, 404);
  if (!row.receipt_key) return c.json({ ok: true });
  const extras = await extraReceiptsOf(db, book.kind, id);
  const wanted = c.req.query("file") || receiptIdOf(row.receipt_key);
  let removed: { key: string; name: string | null };
  if (wanted === receiptIdOf(row.receipt_key)) {
    removed = { key: row.receipt_key, name: row.receipt_name };
    const next = extras[0];
    const promote = db.prepare(`UPDATE ${book.table} SET receipt_key = ?, receipt_name = ?, receipt_type = ?, receipt_size = ? WHERE id = ?`)
      .bind(next?.file_key ?? null, next?.file_name ?? null, next?.file_type ?? null, next?.file_size ?? null, id);
    await db.batch(next ? [promote, db.prepare("DELETE FROM extra_receipts WHERE id = ?").bind(next.id)] : [promote]);
  } else {
    const extra = extras.find((item) => item.id === wanted);
    if (!extra) throw new InputError("That receipt is no longer here.", 404);
    removed = { key: extra.file_key, name: extra.file_name };
    await db.prepare("DELETE FROM extra_receipts WHERE id = ?").bind(extra.id).run();
  }
  await c.env.RECEIPTS.delete(removed.key);
  const detail = await withClosedMonth(db, `Receipt: removed ${removed.name || "file"}`, [row.day]);
  if (detail) {
    await recordActivity(db, { kind: book.kind, entityId: id, actorName: c.get("user").name, action: "updated", detail });
  }
  return c.json({ ok: true });
}

function receiptFile(value: unknown): ReceiptFile | null {
  if (typeof value !== "object" || value === null) return null;
  const file = value as ReceiptFile;
  if (typeof file.size !== "number" || typeof file.name !== "string" || typeof file.type !== "string" || typeof file.arrayBuffer !== "function") {
    return null;
  }
  return file;
}

function optionalDay(value: string | undefined): string | null {
  if (!value) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new InputError("Choose a valid date.");
  const [year, month, date] = value.split("-").map(Number);
  const parsed = new Date(Date.UTC(year, month - 1, date));
  if (parsed.getUTCFullYear() !== year || parsed.getUTCMonth() !== month - 1 || parsed.getUTCDate() !== date) {
    throw new InputError("Choose a valid date.");
  }
  return value;
}

function investmentJson(row: InvestmentRow, log: ActivityEntry[] = []) {
  return {
    id: row.id,
    amountCents: numberOf(row.amount_cents),
    investedOn: row.invested_on,
    note: row.note,
    investorName: row.investor_name,
    investorUserId: row.investor_user_id,
    enteredByName: row.entered_by_name,
    createdAt: row.created_at,
    receiptName: row.receipt_name,
    receiptType: row.receipt_type,
    receiptSize: row.receipt_size == null ? null : numberOf(row.receipt_size),
    receipts: receiptsOf(row),
    needsReview: Number(row.needs_review) === 1,
    locked: Number(row.locked) === 1,
    log,
  };
}

function revenueJson(row: RevenueRow, log: ActivityEntry[] = []) {
  return {
    id: row.id,
    amountCents: numberOf(row.amount_cents),
    receivedOn: row.received_on,
    note: row.note,
    componentId: row.component_id,
    componentName: row.component_name,
    paymentMethodId: row.payment_method_id ?? null,
    paymentMethodName: row.payment_method_name ?? "",
    accountId: row.account_id,
    accountName: row.account_name ?? "",
    enteredByName: row.entered_by_name,
    createdAt: row.created_at,
    needsReview: Number(row.needs_review) === 1,
    locked: Number(row.locked) === 1,
    log,
  };
}

async function listPaymentMethods(db: BookDb): Promise<{ id: string; name: string; entryCount: number }[]> {
  const { results } = await db
    .prepare(
      `SELECT p.id, p.name, COUNT(e.id) AS entry_count
       FROM payment_methods p
       LEFT JOIN expenses e ON e.payment_method_id = p.id
       WHERE p.id <> '${CARD_METHOD}' OR EXISTS (SELECT 1 FROM credit_cards)
       GROUP BY p.id
       ORDER BY p.sort_order, p.name`,
    )
    .all<NamedRow>();
  return results.map((row) => ({ id: row.id, name: row.name, entryCount: numberOf(row.entry_count) }));
}

async function listCategories(
  db: BookDb,
): Promise<{ id: string; name: string; entryCount: number; budgetCents: number | null; monthCents: number }[]> {
  const month = istMonth();
  const { results } = await db
    .prepare(
      `SELECT c.id, c.name, COUNT(e.id) AS entry_count, b.monthly_cents AS budget_cents,
         COALESCE(SUM(CASE WHEN e.spent_on >= ? AND e.spent_on < ? THEN e.amount_cents ELSE 0 END), 0) AS month_cents
       FROM expense_categories c
       LEFT JOIN expenses e ON e.category_id = c.id
       LEFT JOIN category_budgets b ON b.category_id = c.id
       GROUP BY c.id
       ORDER BY c.sort_order, c.name`,
    )
    .bind(`${month}-01`, `${shiftMonth(month, 1)}-01`)
    .all<NamedRow & { budget_cents: number | null; month_cents: number }>();
  return results.map((row) => ({
    id: row.id,
    name: row.name,
    entryCount: numberOf(row.entry_count),
    budgetCents: row.budget_cents == null ? null : numberOf(row.budget_cents),
    monthCents: numberOf(row.month_cents),
  }));
}

async function listComponents(db: BookDb): Promise<{ id: string; name: string; entryCount: number }[]> {
  const { results } = await db
    .prepare(
      `SELECT c.id, c.name, COUNT(r.id) AS entry_count
       FROM revenue_components c
       LEFT JOIN revenues r ON r.component_id = c.id
       GROUP BY c.id
       ORDER BY c.sort_order, c.name`,
    )
    .all<NamedRow>();
  return results.map((row) => ({ id: row.id, name: row.name, entryCount: numberOf(row.entry_count) }));
}

async function readExpense(db: BookDb, input: Record<string, unknown>, previous?: { spread_months: number | null; spread_from: string | null; spent_on: string }) {
  const categoryId = requiredId(input.categoryId, "Choose a type of expense.");
  const category = await db.prepare("SELECT id FROM expense_categories WHERE id = ?").bind(categoryId).first();
  if (!category) throw new InputError("Choose a type of expense.");
  const paymentMethodId = requiredId(input.paymentMethodId, "Choose a payment method.");
  const method = await db.prepare("SELECT id, name FROM payment_methods WHERE id = ?").bind(paymentMethodId).first<{ id: string; name: string }>();
  if (!method) throw new InputError("Choose a payment method.");
  const spentOn = day(input.spentOn, "date");
  return {
    categoryId,
    amountCents: moneyCents(input.amount),
    spentOn,
    note: noteOf(input.note),
    paymentMethodId,
    accountId: await accountForMethod(db, method, input.accountId),
    spread: readSpread(input, spentOn, previous ? spreadOf(previous) : undefined),
  };
}

async function mustExpense(db: BookDb, id: string): Promise<ExpenseRow> {
  const row = await db.prepare(`${EXPENSE_SELECT} WHERE e.id = ?`).bind(id).first<ExpenseRow>();
  if (!row) throw new InputError("That expense is no longer here.", 404);
  return row;
}

async function readInvestment(db: BookDb, input: Record<string, unknown>) {
  let investorName = "";
  let investorUserId: string | null = null;
  const rawId = input.investorUserId;
  if (typeof rawId === "string" && rawId.trim()) {
    const partner = await db.prepare("SELECT id, name FROM users WHERE id = ?").bind(rawId.trim()).first<{ id: string; name: string }>();
    if (!partner) throw new InputError("Choose a partner.");
    investorName = partner.name;
    investorUserId = partner.id;
  } else {
    investorName = personName(input.investorName, "Investor name");
    const matches = await db
      .prepare("SELECT id, name FROM users WHERE name = ? COLLATE NOCASE")
      .bind(investorName)
      .all<{ id: string; name: string }>();
    const match = matches.results.length === 1 ? matches.results[0] : undefined;
    if (match) {
      investorName = match.name;
      investorUserId = match.id;
    }
  }
  return {
    investorName,
    investorUserId,
    amountCents: moneyCents(input.amount),
    investedOn: day(input.investedOn, "date"),
    note: noteOf(input.note),
  };
}

async function mustInvestment(db: BookDb, id: string): Promise<InvestmentRow> {
  const row = await db.prepare(`${INVESTMENT_SELECT} WHERE i.id = ?`).bind(id).first<InvestmentRow>();
  if (!row) throw new InputError("That investment is no longer here.", 404);
  return row;
}

async function readRevenue(db: BookDb, input: Record<string, unknown>) {
  const componentId = requiredId(input.componentId, "Choose a revenue component.");
  const component = await db.prepare("SELECT id FROM revenue_components WHERE id = ?").bind(componentId).first();
  if (!component) throw new InputError("Choose a revenue component.");
  const paymentMethodId = requiredId(input.paymentMethodId, "Choose Cash or Bank.");
  const method = await db.prepare("SELECT id, name FROM payment_methods WHERE id = ?").bind(paymentMethodId).first<{ id: string; name: string }>();
  if (!method) throw new InputError("Choose Cash or Bank.");
  return {
    componentId,
    paymentMethodId,
    accountId: await accountForMethod(db, method, input.accountId),
    amountCents: moneyCents(input.amount),
    receivedOn: day(input.receivedOn, "date"),
    note: noteOf(input.note),
  };
}

async function mustRevenue(db: BookDb, id: string): Promise<RevenueRow> {
  const row = await db.prepare(`${REVENUE_SELECT} WHERE r.id = ?`).bind(id).first<RevenueRow>();
  if (!row) throw new InputError("That revenue entry is no longer here.", 404);
  return row;
}

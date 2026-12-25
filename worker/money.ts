import type { Hono } from "hono";
import { calendarDay, clip, createdDetail, recordActivity, rupees } from "./activity";
import { numberOf, shortText, wholeNumber } from "./db";
import { InputError } from "./errors";
import { closedMonthList, partnerShares } from "./months";
import { bookValue, settleUp } from "./pure";
import { istToday } from "./reports";
import type { AppEnv, BookDb } from "./types";
import { day, jsonObject, moneyCents, noteOf, requiredId } from "./validate";

type MoneyRow = { name: string; total_cents: number };

async function partyNames(db: BookDb): Promise<{ investors: { name: string; totalCents: number }[]; names: string[] }> {
  const [investors, users] = await Promise.all([
    db
      .prepare("SELECT investor_name AS name, SUM(amount_cents) AS total_cents FROM investments GROUP BY investor_name ORDER BY total_cents DESC, investor_name")
      .all<MoneyRow>(),
    db.prepare("SELECT name FROM users ORDER BY name COLLATE NOCASE").all<{ name: string }>(),
  ]);
  const rows = investors.results.map((row) => ({ name: row.name, totalCents: numberOf(row.total_cents) }));
  const names = [...new Set([...rows.map((row) => row.name), ...users.results.map((row) => row.name)])];
  return { investors: rows, names };
}

export async function settleSnapshot(db: BookDb) {
  const [parties, totals, history] = await Promise.all([
    partyNames(db),
    db
      .prepare(
        `SELECT
           (SELECT COALESCE(SUM(amount_cents), 0) FROM revenues) AS revenue,
           (SELECT COALESCE(SUM(amount_cents), 0) FROM expenses) AS expenses`,
      )
      .first<{ revenue: number; expenses: number }>(),
    db
      .prepare("SELECT id, from_name, to_name, amount_cents, settled_on, note, entered_by_name, created_at FROM settlements ORDER BY settled_on DESC, created_at DESC")
      .all<{ id: string; from_name: string | null; to_name: string; amount_cents: number; settled_on: string; note: string; entered_by_name: string; created_at: string }>(),
  ]);
  const keptCents = numberOf(totals?.revenue) - numberOf(totals?.expenses);
  const received: Record<string, number> = {};
  for (const row of history.results) {
    const amount = numberOf(row.amount_cents);
    received[row.to_name] = (received[row.to_name] ?? 0) + amount;
    if (row.from_name) received[row.from_name] = (received[row.from_name] ?? 0) - amount;
  }
  const settled = settleUp(
    parties.investors.map((row) => ({ name: row.name, investedCents: row.totalCents })),
    received,
  );
  const entitled = new Map(partnerShares(parties.investors, keptCents).map((row) => [row.name, row.shareCents]));
  return {
    keptCents,
    paidOutCents: settled.paidOutCents,
    stillInStationCents: keptCents - settled.paidOutCents,
    parties: parties.names,
    lines: settled.lines.map((line) => ({ ...line, entitledCents: entitled.get(line.name) ?? 0 })),
    transfers: settled.transfers,
    settlements: history.results.map((row) => ({
      id: row.id,
      fromName: row.from_name,
      toName: row.to_name,
      amountCents: numberOf(row.amount_cents),
      settledOn: row.settled_on,
      note: row.note ?? "",
      enteredByName: row.entered_by_name,
      createdAt: row.created_at,
    })),
  };
}

type ShareRow = {
  call_id: string;
  partner_user_id: string;
  partner_name: string;
  amount_cents: number;
  investment_id: string | null;
  paid_on: string | null;
};

export async function capitalCalls(db: BookDb) {
  const [calls, shares] = await Promise.all([
    db.prepare("SELECT id, title, due_on, note, created_by_name, created_at FROM capital_calls ORDER BY due_on DESC, created_at DESC").all<{
      id: string;
      title: string;
      due_on: string;
      note: string;
      created_by_name: string;
      created_at: string;
    }>(),
    db.prepare("SELECT call_id, partner_user_id, partner_name, amount_cents, investment_id, paid_on FROM capital_call_shares ORDER BY partner_name COLLATE NOCASE").all<ShareRow>(),
  ]);
  const byCall = new Map<string, ShareRow[]>();
  for (const share of shares.results) {
    const list = byCall.get(share.call_id) ?? [];
    list.push(share);
    byCall.set(share.call_id, list);
  }
  return calls.results.map((call) => {
    const list = (byCall.get(call.id) ?? []).map((share) => ({
      partnerUserId: share.partner_user_id,
      partnerName: share.partner_name,
      amountCents: numberOf(share.amount_cents),
      investmentId: share.investment_id,
      paidOn: share.paid_on,
    }));
    return {
      id: call.id,
      title: call.title,
      dueOn: call.due_on,
      note: call.note ?? "",
      createdByName: call.created_by_name,
      createdAt: call.created_at,
      shares: list,
      totalCents: list.reduce((sum, share) => sum + share.amountCents, 0),
      paidCents: list.filter((share) => share.investmentId).reduce((sum, share) => sum + share.amountCents, 0),
    };
  });
}

export async function capitalOwed(db: BookDb) {
  const { results } = await db
    .prepare(
      `SELECT k.id AS call_id, k.title, k.due_on, s.partner_name, s.amount_cents
       FROM capital_call_shares s JOIN capital_calls k ON k.id = s.call_id
       WHERE s.investment_id IS NULL
       ORDER BY k.due_on, s.partner_name COLLATE NOCASE`,
    )
    .all<{ call_id: string; title: string; due_on: string; partner_name: string; amount_cents: number }>();
  return results.map((row) => ({ callId: row.call_id, title: row.title, dueOn: row.due_on, partnerName: row.partner_name, amountCents: numberOf(row.amount_cents) }));
}

type AssetRow = {
  id: string;
  name: string;
  purchased_on: string;
  cost_cents: number;
  life_months: number | null;
  note: string;
  expense_id: string | null;
  created_by_name: string;
  created_at: string;
  expense_label: string | null;
};

function assetJson(row: AssetRow, today: string) {
  const cost = numberOf(row.cost_cents);
  const life = row.life_months == null ? null : numberOf(row.life_months);
  return {
    id: row.id,
    name: row.name,
    purchasedOn: row.purchased_on,
    costCents: cost,
    lifeMonths: life,
    note: row.note ?? "",
    expenseId: row.expense_id,
    expenseLabel: row.expense_label,
    createdByName: row.created_by_name,
    bookCents: bookValue(cost, row.purchased_on, life, today),
    monthlyCents: life ? Math.round(cost / life) : 0,
  };
}

export async function assetTotals(db: BookDb, asOf: string) {
  const { results } = await db
    .prepare("SELECT cost_cents, purchased_on, life_months FROM assets WHERE purchased_on <= ?")
    .bind(asOf)
    .all<{ cost_cents: number; purchased_on: string; life_months: number | null }>();
  let costCents = 0;
  let bookCents = 0;
  for (const row of results) {
    const cost = numberOf(row.cost_cents);
    costCents += cost;
    bookCents += bookValue(cost, row.purchased_on, row.life_months == null ? null : numberOf(row.life_months), asOf);
  }
  return { count: results.length, costCents, bookCents };
}

async function readAsset(db: BookDb, input: Record<string, unknown>) {
  const expenseId = typeof input.expenseId === "string" && input.expenseId.trim() ? input.expenseId.trim() : null;
  if (expenseId) {
    const found = await db.prepare("SELECT id FROM expenses WHERE id = ?").bind(expenseId).first();
    if (!found) throw new InputError("That expense is no longer here.");
  }
  const life = input.lifeMonths == null || input.lifeMonths === "" ? null : wholeNumber(input.lifeMonths, "useful life in months", 1, 600);
  return {
    name: shortText(input.name, "asset name"),
    purchasedOn: day(input.purchasedOn, "purchase date"),
    costCents: moneyCents(input.cost),
    lifeMonths: life,
    note: noteOf(input.note),
    expenseId,
  };
}

export function registerMoney(app: Hono<AppEnv>) {
  app.get("/api/settle", async (c) => c.json(await settleSnapshot(c.get("db"))));

  app.post("/api/settlements", async (c) => {
    const input = await jsonObject(c.req.raw);
    const { names } = await partyNames(c.get("db"));
    const fromRaw = typeof input.fromName === "string" ? input.fromName.trim() : "";
    const toName = typeof input.toName === "string" ? input.toName.trim() : "";
    if (!names.includes(toName)) throw new InputError("Choose who received the money.");
    const fromName = fromRaw === "" ? null : fromRaw;
    if (fromName !== null && !names.includes(fromName)) throw new InputError("Choose who paid.");
    if (fromName === toName) throw new InputError("Choose two different people.");
    const amountCents = moneyCents(input.amount);
    const settledOn = day(input.settledOn, "date");
    const note = noteOf(input.note);
    await c.get("db").prepare(
      "INSERT INTO settlements (id, from_name, to_name, amount_cents, settled_on, note, entered_by_name, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
    )
      .bind(crypto.randomUUID(), fromName, toName, amountCents, settledOn, note, c.get("user").name, new Date().toISOString())
      .run();
    return c.json(await settleSnapshot(c.get("db")));
  });

  app.get("/api/capital-calls", async (c) => {
    const db = c.get("db");
    const [calls, partners, open, closedMonths] = await Promise.all([
      capitalCalls(db),
      db.prepare("SELECT id, name FROM users ORDER BY name COLLATE NOCASE").all<{ id: string; name: string }>(),
      db
        .prepare(
          `SELECT i.id, i.investor_user_id, i.investor_name, i.amount_cents, i.invested_on
           FROM investments i
           WHERE i.investor_user_id IS NOT NULL
             AND NOT EXISTS (SELECT 1 FROM capital_call_shares s WHERE s.investment_id = i.id)
           ORDER BY i.invested_on DESC
           LIMIT 200`,
        )
        .all<{ id: string; investor_user_id: string; investor_name: string; amount_cents: number; invested_on: string }>(),
      closedMonthList(db),
    ]);
    return c.json({
      calls,
      closedMonths,
      partners: partners.results,
      openInvestments: open.results.map((row) => ({
        id: row.id,
        investorUserId: row.investor_user_id,
        investorName: row.investor_name,
        amountCents: numberOf(row.amount_cents),
        investedOn: row.invested_on,
      })),
    });
  });

  app.post("/api/capital-calls", async (c) => {
    const input = await jsonObject(c.req.raw);
    const title = shortText(input.title, "call title");
    const dueOn = day(input.dueOn, "due date");
    const note = noteOf(input.note);
    if (!Array.isArray(input.shares) || input.shares.length === 0) throw new InputError("Add at least one partner to the call.");
    const partners = await c.get("db").prepare("SELECT id, name FROM users").all<{ id: string; name: string }>();
    const byId = new Map(partners.results.map((row) => [row.id, row.name]));
    const shares: { userId: string; name: string; amountCents: number }[] = [];
    for (const item of input.shares as unknown[]) {
      if (!item || typeof item !== "object") throw new InputError("Add at least one partner to the call.");
      const share = item as Record<string, unknown>;
      const userId = requiredId(share.partnerUserId, "Choose a partner.");
      const name = byId.get(userId);
      if (!name) throw new InputError("Choose a partner.");
      if (shares.some((row) => row.userId === userId)) continue;
      shares.push({ userId, name, amountCents: moneyCents(share.amount) });
    }
    const id = crypto.randomUUID();
    const user = c.get("user");
    const statements = [
      c.get("db").prepare("INSERT INTO capital_calls (id, title, due_on, note, created_by_name, created_at) VALUES (?, ?, ?, ?, ?, ?)").bind(
        id,
        title,
        dueOn,
        note,
        user.name,
        new Date().toISOString(),
      ),
      ...shares.map((share) =>
        c.get("db").prepare("INSERT INTO capital_call_shares (call_id, partner_user_id, partner_name, amount_cents) VALUES (?, ?, ?, ?)").bind(
          id,
          share.userId,
          share.name,
          share.amountCents,
        ),
      ),
    ];
    await c.get("db").batch(statements);
    return c.json({ id });
  });

  app.post("/api/capital-calls/:id/shares/:userId/pay", async (c) => {
    const callId = c.req.param("id");
    const userId = c.req.param("userId");
    const db = c.get("db");
    const share = await db
      .prepare(
        `SELECT s.partner_user_id, s.partner_name, s.amount_cents, s.investment_id, k.title
         FROM capital_call_shares s JOIN capital_calls k ON k.id = s.call_id
         WHERE s.call_id = ? AND s.partner_user_id = ?`,
      )
      .bind(callId, userId)
      .first<{ partner_user_id: string; partner_name: string; amount_cents: number; investment_id: string | null; title: string }>();
    if (!share) throw new InputError("That call share is no longer here.", 404);
    if (share.investment_id) throw new InputError("That share is already paid.", 409);
    const input = await jsonObject(c.req.raw);
    const linkId = typeof input.investmentId === "string" && input.investmentId.trim() ? input.investmentId.trim() : null;
    if (linkId) {
      const investment = await db
        .prepare("SELECT id, invested_on FROM investments WHERE id = ? AND NOT EXISTS (SELECT 1 FROM capital_call_shares s WHERE s.investment_id = investments.id)")
        .bind(linkId)
        .first<{ id: string; invested_on: string }>();
      if (!investment) throw new InputError("Choose an investment that is not already linked to a call.");
      await db
        .prepare("UPDATE capital_call_shares SET investment_id = ?, paid_on = ? WHERE call_id = ? AND partner_user_id = ?")
        .bind(investment.id, investment.invested_on, callId, userId)
        .run();
      return c.json({ ok: true, investmentId: investment.id });
    }
    const paidOn = day(input.paidOn, "date");
    const user = c.get("user");
    const investmentId = crypto.randomUUID();
    const amount = numberOf(share.amount_cents);
    const note = clip(`Capital call: ${share.title}`);
    await db.batch([
      db
        .prepare(
          `INSERT INTO investments (id, investor_name, investor_user_id, amount_cents, invested_on, note, entered_by, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .bind(investmentId, share.partner_name, share.partner_user_id, amount, paidOn, note, user.id, new Date().toISOString()),
      db.prepare("UPDATE capital_call_shares SET investment_id = ?, paid_on = ? WHERE call_id = ? AND partner_user_id = ?").bind(investmentId, paidOn, callId, userId),
    ]);
    await recordActivity(db, {
      kind: "investment",
      entityId: investmentId,
      actorName: user.name,
      action: "created",
      detail: createdDetail([
        { label: "Amount", value: rupees(amount) },
        { label: "Date", value: calendarDay(paidOn) },
        { label: "Investor", value: share.partner_name },
        { label: "Capital call", value: clip(share.title) },
      ]),
    });
    return c.json({ ok: true, investmentId });
  });

  app.post("/api/capital-calls/:id/shares/:userId/unlink", async (c) => {
    const result = await c.get("db").prepare("UPDATE capital_call_shares SET investment_id = NULL, paid_on = NULL WHERE call_id = ? AND partner_user_id = ?")
      .bind(c.req.param("id"), c.req.param("userId"))
      .run();
    if (!result.meta.changes) throw new InputError("That call share is no longer here.", 404);
    return c.json({ ok: true });
  });

  const ASSET_SELECT = `SELECT a.id, a.name, a.purchased_on, a.cost_cents, a.life_months, a.note, a.expense_id, a.created_by_name, a.created_at,
      CASE WHEN e.id IS NULL THEN NULL ELSE c.name || ' · ' || e.spent_on END AS expense_label
    FROM assets a
    LEFT JOIN expenses e ON e.id = a.expense_id
    LEFT JOIN expense_categories c ON c.id = e.category_id`;

  app.get("/api/assets", async (c) => {
    const today = istToday();
    const [assets, expenses] = await Promise.all([
      c.get("db").prepare(`${ASSET_SELECT} ORDER BY a.purchased_on DESC, a.created_at DESC`).all<AssetRow>(),
      c.get("db").prepare(
        `SELECT e.id, e.spent_on, e.amount_cents, e.note, c.name AS category_name
         FROM expenses e JOIN expense_categories c ON c.id = e.category_id
         ORDER BY e.amount_cents DESC, e.spent_on DESC LIMIT 200`,
      ).all<{ id: string; spent_on: string; amount_cents: number; note: string; category_name: string }>(),
    ]);
    const list = assets.results.map((row) => assetJson(row, today));
    return c.json({
      today,
      assets: list,
      costCents: list.reduce((sum, row) => sum + row.costCents, 0),
      bookCents: list.reduce((sum, row) => sum + row.bookCents, 0),
      expenseOptions: expenses.results.map((row) => ({
        id: row.id,
        spentOn: row.spent_on,
        amountCents: numberOf(row.amount_cents),
        note: row.note ?? "",
        categoryName: row.category_name,
      })),
    });
  });

  app.post("/api/assets", async (c) => {
    const input = await readAsset(c.get("db"), await jsonObject(c.req.raw));
    const id = crypto.randomUUID();
    await c.get("db").prepare(
      "INSERT INTO assets (id, name, purchased_on, cost_cents, life_months, note, expense_id, created_by_name, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
    )
      .bind(id, input.name, input.purchasedOn, input.costCents, input.lifeMonths, input.note, input.expenseId, c.get("user").name, new Date().toISOString())
      .run();
    return c.json({ id });
  });

  app.patch("/api/assets/:id", async (c) => {
    const id = c.req.param("id");
    const input = await readAsset(c.get("db"), await jsonObject(c.req.raw));
    const result = await c.get("db").prepare(
      "UPDATE assets SET name = ?, purchased_on = ?, cost_cents = ?, life_months = ?, note = ?, expense_id = ? WHERE id = ?",
    )
      .bind(input.name, input.purchasedOn, input.costCents, input.lifeMonths, input.note, input.expenseId, id)
      .run();
    if (!result.meta.changes) throw new InputError("That asset is no longer here.", 404);
    return c.json({ id });
  });

  app.delete("/api/assets/:id", async (c) => {
    const result = await c.get("db").prepare("DELETE FROM assets WHERE id = ?").bind(c.req.param("id")).run();
    if (!result.meta.changes) throw new InputError("That asset is no longer here.", 404);
    return c.json({ ok: true });
  });
}
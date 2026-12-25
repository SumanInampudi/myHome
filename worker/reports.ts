import type { BookDb } from "./types";

export type MoneyGroup = { name: string; totalCents: number };
export type MonthRow = { month: string; revenueCents: number; expensesCents: number; investedCents: number };

export function istToday(date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const read = (type: string) => parts.find((part) => part.type === type)?.value ?? "";
  return `${read("year")}-${read("month")}-${read("day")}`;
}

export function istMonthStart(today = istToday()): string {
  return `${today.slice(0, 7)}-01`;
}

function numberOf(value: unknown): number {
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) ? parsed : 0;
}

async function total(
  db: BookDb,
  table: "expenses" | "investments" | "revenues",
  column: "spent_on" | "invested_on" | "received_on",
  from: string | null,
  to: string | null,
): Promise<number> {
  const clauses: string[] = [];
  const binds: string[] = [];
  if (from) {
    clauses.push(`${column} >= ?`);
    binds.push(from);
  }
  if (to) {
    clauses.push(`${column} <= ?`);
    binds.push(to);
  }
  const where = clauses.length ? `WHERE ${clauses.join(" AND ")}` : "";
  const row = await db.prepare(`SELECT COALESCE(SUM(amount_cents), 0) AS total FROM ${table} ${where}`).bind(...binds).first<{ total: number }>();
  return numberOf(row?.total);
}

async function groups(
  db: BookDb,
  sql: string,
  binds: string[],
): Promise<MoneyGroup[]> {
  const { results } = await db.prepare(sql).bind(...binds).all<{ name: string; total_cents: number }>();
  return results.map((row) => ({ name: row.name, totalCents: numberOf(row.total_cents) }));
}

function where(column: string, from: string | null, to: string | null): { sql: string; binds: string[] } {
  const clauses: string[] = [];
  const binds: string[] = [];
  if (from) {
    clauses.push(`${column} >= ?`);
    binds.push(from);
  }
  if (to) {
    clauses.push(`${column} <= ?`);
    binds.push(to);
  }
  return { sql: clauses.length ? `WHERE ${clauses.join(" AND ")}` : "", binds };
}

export async function monthSnapshot(db: BookDb): Promise<{
  investedCents: number;
  revenueCents: number;
  expensesCents: number;
  surplusCents: number;
}> {
  const today = istToday();
  const from = istMonthStart(today);
  const [investedCents, revenueCents, expensesCents] = await Promise.all([
    total(db, "investments", "invested_on", from, today),
    total(db, "revenues", "received_on", from, today),
    total(db, "expenses", "spent_on", from, today),
  ]);
  return { investedCents, revenueCents, expensesCents, surplusCents: revenueCents - expensesCents };
}

export async function buildReport(db: BookDb, from: string | null, to: string | null) {
  const asOfTo = to;
  const expenseWhere = where("e.spent_on", from, to);
  const revenueWhere = where("r.received_on", from, to);
  const capitalGroups = where("invested_on", null, asOfTo);
  const monthExpense = where("spent_on", from, to);
  const monthRevenue = where("received_on", from, to);
  const monthInvested = where("invested_on", from, to);

  const [
    capitalPaise,
    revenueAsOfPaise,
    expensesAsOfPaise,
    periodRevenue,
    periodExpenses,
    partners,
    byCategory,
    byComponent,
    expenseMonths,
    revenueMonths,
    investedMonths,
  ] = await Promise.all([
    total(db, "investments", "invested_on", null, asOfTo),
    total(db, "revenues", "received_on", null, asOfTo),
    total(db, "expenses", "spent_on", null, asOfTo),
    total(db, "revenues", "received_on", from, to),
    total(db, "expenses", "spent_on", from, to),
    groups(
      db,
      `SELECT investor_name AS name, SUM(amount_cents) AS total_cents
       FROM investments ${capitalGroups.sql}
       GROUP BY investor_name
       ORDER BY total_cents DESC, investor_name`,
      capitalGroups.binds,
    ),
    groups(
      db,
      `SELECT c.name AS name, COALESCE(SUM(e.amount_cents), 0) AS total_cents
       FROM expense_categories c
       LEFT JOIN expenses e ON e.category_id = c.id ${expenseWhere.sql ? `AND ${expenseWhere.sql.replace("WHERE ", "")}` : ""}
       GROUP BY c.id
       HAVING COALESCE(SUM(e.amount_cents), 0) > 0
       ORDER BY total_cents DESC, c.name`,
      expenseWhere.binds,
    ),
    groups(
      db,
      `SELECT c.name AS name, COALESCE(SUM(r.amount_cents), 0) AS total_cents
       FROM revenue_components c
       LEFT JOIN revenues r ON r.component_id = c.id ${revenueWhere.sql ? `AND ${revenueWhere.sql.replace("WHERE ", "")}` : ""}
       GROUP BY c.id
       HAVING COALESCE(SUM(r.amount_cents), 0) > 0
       ORDER BY total_cents DESC, c.name`,
      revenueWhere.binds,
    ),
    monthTotals(db, "expenses", "spent_on", monthExpense),
    monthTotals(db, "revenues", "received_on", monthRevenue),
    monthTotals(db, "investments", "invested_on", monthInvested),
  ]);

  const surplusCents = revenueAsOfPaise - expensesAsOfPaise;
  return {
    from,
    to,
    currency: "INR",
    timeZone: "Asia/Kolkata",
    balance: {
      cashCents: capitalPaise + surplusCents,
      capitalCents: capitalPaise,
      surplusCents,
      partners,
    },
    income: {
      revenueCents: periodRevenue,
      expensesCents: periodExpenses,
      netCents: periodRevenue - periodExpenses,
      byCategory,
      byComponent,
    },
    months: mergeMonths(revenueMonths, expenseMonths, investedMonths),
  };
}

async function monthTotals(
  db: BookDb,
  table: string,
  column: string,
  filter: { sql: string; binds: string[] },
): Promise<{ month: string; totalCents: number }[]> {
  const { results } = await db
    .prepare(
      `SELECT substr(${column}, 1, 7) AS month, SUM(amount_cents) AS total_cents
       FROM ${table} ${filter.sql}
       GROUP BY month
       ORDER BY month`,
    )
    .bind(...filter.binds)
    .all<{ month: string; total_cents: number }>();
  return results.map((row) => ({ month: row.month, totalCents: numberOf(row.total_cents) }));
}

function mergeMonths(
  revenue: { month: string; totalCents: number }[],
  expenses: { month: string; totalCents: number }[],
  invested: { month: string; totalCents: number }[],
): MonthRow[] {
  const months = new Set([...revenue, ...expenses, ...invested].map((row) => row.month));
  const read = (rows: { month: string; totalCents: number }[], month: string) =>
    rows.find((row) => row.month === month)?.totalCents ?? 0;
  return [...months].sort().map((month) => ({
    month,
    revenueCents: read(revenue, month),
    expensesCents: read(expenses, month),
    investedCents: read(invested, month),
  }));
}

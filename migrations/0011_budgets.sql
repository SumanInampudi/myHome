CREATE TABLE IF NOT EXISTS category_budgets (
  category_id TEXT PRIMARY KEY,
  monthly_cents INTEGER NOT NULL CHECK (monthly_cents > 0),
  updated_by_name TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

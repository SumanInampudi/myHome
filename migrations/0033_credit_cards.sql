CREATE TABLE IF NOT EXISTS credit_cards (
  account_id TEXT PRIMARY KEY,
  opening_owed_cents INTEGER NOT NULL DEFAULT 0 CHECK (opening_owed_cents >= 0),
  limit_cents INTEGER CHECK (limit_cents IS NULL OR limit_cents > 0),
  statement_day INTEGER CHECK (statement_day IS NULL OR statement_day BETWEEN 1 AND 31),
  due_day INTEGER CHECK (due_day IS NULL OR due_day BETWEEN 1 AND 31)
);

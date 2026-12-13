CREATE TABLE IF NOT EXISTS assets (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  purchased_on TEXT NOT NULL,
  cost_cents INTEGER NOT NULL CHECK (cost_cents > 0),
  life_months INTEGER,
  note TEXT NOT NULL DEFAULT '',
  expense_id TEXT,
  created_by_name TEXT NOT NULL,
  created_at TEXT NOT NULL
);

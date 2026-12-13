CREATE TABLE IF NOT EXISTS settlements (
  id TEXT PRIMARY KEY,
  from_name TEXT,
  to_name TEXT NOT NULL,
  amount_cents INTEGER NOT NULL CHECK (amount_cents > 0),
  settled_on TEXT NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  entered_by_name TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_settlements_day ON settlements (settled_on);

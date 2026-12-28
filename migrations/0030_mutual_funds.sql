CREATE TABLE IF NOT EXISTS mutual_funds (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL COLLATE NOCASE UNIQUE,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS fund_entries (
  id TEXT PRIMARY KEY,
  fund_id TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('buy', 'sell')),
  moved_on TEXT NOT NULL,
  amount_cents INTEGER NOT NULL CHECK (amount_cents > 0),
  cost_cents INTEGER NOT NULL CHECK (cost_cents > 0),
  account_id TEXT,
  note TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  FOREIGN KEY (fund_id) REFERENCES mutual_funds(id)
);

CREATE INDEX IF NOT EXISTS idx_fund_entries_fund ON fund_entries (fund_id, moved_on);
CREATE INDEX IF NOT EXISTS idx_fund_entries_account ON fund_entries (account_id, moved_on);

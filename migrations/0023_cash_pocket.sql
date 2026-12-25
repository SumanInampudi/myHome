CREATE TABLE IF NOT EXISTS cash_openings (
  id TEXT PRIMARY KEY,
  opening_on TEXT NOT NULL,
  bank_cents INTEGER NOT NULL DEFAULT 0 CHECK (bank_cents >= 0),
  cash_cents INTEGER NOT NULL DEFAULT 0 CHECK (cash_cents >= 0),
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS cash_movements (
  id TEXT PRIMARY KEY,
  moved_on TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('withdraw', 'deposit')),
  amount_cents INTEGER NOT NULL CHECK (amount_cents > 0),
  note TEXT NOT NULL DEFAULT '',
  locked INTEGER NOT NULL DEFAULT 0,
  created_by TEXT NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_cash_movements_on ON cash_movements(moved_on);

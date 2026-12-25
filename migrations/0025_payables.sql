CREATE TABLE IF NOT EXISTS payables (
  id TEXT PRIMARY KEY,
  person_name TEXT NOT NULL,
  borrowed_on TEXT NOT NULL,
  due_on TEXT,
  amount_cents INTEGER NOT NULL CHECK (amount_cents > 0),
  note TEXT NOT NULL DEFAULT '',
  locked INTEGER NOT NULL DEFAULT 0,
  created_by TEXT NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS payable_payments (
  id TEXT PRIMARY KEY,
  payable_id TEXT NOT NULL REFERENCES payables(id) ON DELETE CASCADE,
  paid_on TEXT NOT NULL,
  amount_cents INTEGER NOT NULL DEFAULT 0 CHECK (amount_cents >= 0),
  interest_cents INTEGER NOT NULL DEFAULT 0,
  paid_from TEXT NOT NULL DEFAULT 'bank',
  note TEXT NOT NULL DEFAULT '',
  created_by TEXT NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_payables_borrowed_on ON payables(borrowed_on);
CREATE INDEX IF NOT EXISTS idx_payable_payments_payable ON payable_payments(payable_id);

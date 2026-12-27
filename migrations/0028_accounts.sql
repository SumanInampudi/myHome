CREATE TABLE IF NOT EXISTS accounts (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('cash', 'bank')),
  opening_cents INTEGER NOT NULL DEFAULT 0 CHECK (opening_cents >= 0),
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

INSERT OR IGNORE INTO accounts (id, name, kind, opening_cents, sort_order, created_at)
SELECT 'cash', 'Cash', 'cash', COALESCE((SELECT cash_cents FROM cash_openings WHERE id = 'current'), 0), 0, strftime('%Y-%m-%dT%H:%M:%fZ', 'now');

INSERT OR IGNORE INTO accounts (id, name, kind, opening_cents, sort_order, created_at)
SELECT 'bank', 'Bank', 'bank', COALESCE((SELECT bank_cents FROM cash_openings WHERE id = 'current'), 0), 1, strftime('%Y-%m-%dT%H:%M:%fZ', 'now');

ALTER TABLE expenses ADD COLUMN account_id TEXT;
ALTER TABLE revenues ADD COLUMN account_id TEXT;
ALTER TABLE receivable_payments ADD COLUMN account_id TEXT;
ALTER TABLE cash_movements ADD COLUMN from_account TEXT;
ALTER TABLE cash_movements ADD COLUMN to_account TEXT;

UPDATE cash_movements SET from_account = CASE kind WHEN 'withdraw' THEN 'bank' ELSE 'cash' END WHERE from_account IS NULL;
UPDATE cash_movements SET to_account = CASE kind WHEN 'withdraw' THEN 'cash' ELSE 'bank' END WHERE to_account IS NULL;

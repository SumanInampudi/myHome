CREATE TABLE IF NOT EXISTS payment_methods (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL COLLATE NOCASE UNIQUE,
  sort_order INTEGER NOT NULL DEFAULT 100,
  created_at TEXT NOT NULL
);

INSERT OR IGNORE INTO payment_methods (id, name, sort_order, created_at) VALUES
  ('pm-cash', 'Cash', 10, datetime('now')),
  ('pm-upi', 'UPI', 20, datetime('now')),
  ('pm-bank', 'Bank Transfer', 30, datetime('now'));

ALTER TABLE expenses ADD COLUMN payment_method_id TEXT REFERENCES payment_methods(id);

UPDATE expenses SET payment_method_id = CASE tax_tag
  WHEN 'cash' THEN 'pm-cash'
  WHEN 'upi' THEN 'pm-upi'
  WHEN 'bank' THEN 'pm-bank'
  ELSE NULL
END
WHERE payment_method_id IS NULL;
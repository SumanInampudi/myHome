ALTER TABLE receivables ADD COLUMN interest_rate_monthly REAL NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS receivable_payments_v2 (
  id TEXT PRIMARY KEY,
  receivable_id TEXT NOT NULL REFERENCES receivables(id) ON DELETE CASCADE,
  paid_on TEXT NOT NULL,
  amount_cents INTEGER NOT NULL DEFAULT 0 CHECK (amount_cents >= 0),
  interest_cents INTEGER NOT NULL DEFAULT 0 CHECK (interest_cents >= 0),
  note TEXT NOT NULL DEFAULT '',
  created_by TEXT NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL
);

INSERT OR IGNORE INTO receivable_payments_v2 (id, receivable_id, paid_on, amount_cents, interest_cents, note, created_by, created_at)
SELECT id, receivable_id, paid_on, amount_cents, COALESCE(interest_cents, 0), note, created_by, created_at
FROM receivable_payments;

DROP TABLE receivable_payments;
ALTER TABLE receivable_payments_v2 RENAME TO receivable_payments;
CREATE INDEX IF NOT EXISTS idx_receivable_payments_receivable ON receivable_payments(receivable_id);

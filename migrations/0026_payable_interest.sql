ALTER TABLE payables ADD COLUMN interest_rate_monthly REAL NOT NULL DEFAULT 0;
ALTER TABLE payables ADD COLUMN received_as TEXT NOT NULL DEFAULT 'bank';
ALTER TABLE payable_payments ADD COLUMN interest_cents INTEGER NOT NULL DEFAULT 0;
ALTER TABLE payable_payments ADD COLUMN paid_from TEXT NOT NULL DEFAULT 'bank';

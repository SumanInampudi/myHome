ALTER TABLE fund_entries ADD COLUMN locked INTEGER NOT NULL DEFAULT 0;
ALTER TABLE fund_entries ADD COLUMN buy_id TEXT;
CREATE INDEX IF NOT EXISTS idx_fund_entries_buy ON fund_entries (buy_id);

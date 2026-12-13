ALTER TABLE expenses ADD COLUMN vendor TEXT;
ALTER TABLE expenses ADD COLUMN tax_tag TEXT;
CREATE INDEX IF NOT EXISTS idx_expenses_vendor ON expenses (vendor);

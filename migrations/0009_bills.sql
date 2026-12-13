CREATE TABLE IF NOT EXISTS bills (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  category_id TEXT NOT NULL,
  amount_cents INTEGER NOT NULL CHECK (amount_cents > 0),
  due_day INTEGER NOT NULL CHECK (due_day BETWEEN 1 AND 31),
  vendor TEXT,
  active INTEGER NOT NULL DEFAULT 1,
  created_by_name TEXT NOT NULL,
  created_at TEXT NOT NULL,
  FOREIGN KEY (category_id) REFERENCES expense_categories(id)
);
CREATE TABLE IF NOT EXISTS bill_payments (
  bill_id TEXT NOT NULL,
  month TEXT NOT NULL,
  expense_id TEXT NOT NULL,
  paid_on TEXT NOT NULL,
  paid_by_name TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (bill_id, month)
);

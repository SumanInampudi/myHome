CREATE TABLE IF NOT EXISTS capital_calls (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  due_on TEXT NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  created_by_name TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS capital_call_shares (
  call_id TEXT NOT NULL,
  partner_user_id TEXT NOT NULL,
  partner_name TEXT NOT NULL,
  amount_cents INTEGER NOT NULL CHECK (amount_cents > 0),
  investment_id TEXT,
  paid_on TEXT,
  PRIMARY KEY (call_id, partner_user_id)
);

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT NOT NULL COLLATE NOCASE UNIQUE,
  password_hash TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS expense_categories (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL COLLATE NOCASE UNIQUE,
  sort_order INTEGER NOT NULL DEFAULT 100,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS expenses (
  id TEXT PRIMARY KEY,
  category_id TEXT NOT NULL,
  amount_cents INTEGER NOT NULL CHECK (amount_cents > 0),
  spent_on TEXT NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  entered_by TEXT NOT NULL,
  created_at TEXT NOT NULL,
  FOREIGN KEY (category_id) REFERENCES expense_categories(id),
  FOREIGN KEY (entered_by) REFERENCES users(id)
);

CREATE TABLE IF NOT EXISTS investments (
  id TEXT PRIMARY KEY,
  investor_name TEXT NOT NULL,
  investor_user_id TEXT,
  amount_cents INTEGER NOT NULL CHECK (amount_cents > 0),
  invested_on TEXT NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  entered_by TEXT NOT NULL,
  created_at TEXT NOT NULL,
  FOREIGN KEY (investor_user_id) REFERENCES users(id),
  FOREIGN KEY (entered_by) REFERENCES users(id)
);

CREATE TABLE IF NOT EXISTS revenue_components (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL COLLATE NOCASE UNIQUE,
  sort_order INTEGER NOT NULL DEFAULT 100,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS revenues (
  id TEXT PRIMARY KEY,
  component_id TEXT NOT NULL,
  amount_cents INTEGER NOT NULL CHECK (amount_cents > 0),
  received_on TEXT NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  entered_by TEXT NOT NULL,
  created_at TEXT NOT NULL,
  FOREIGN KEY (component_id) REFERENCES revenue_components(id),
  FOREIGN KEY (entered_by) REFERENCES users(id)
);

CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions (user_id);
CREATE INDEX IF NOT EXISTS idx_expenses_spent ON expenses (spent_on);
CREATE INDEX IF NOT EXISTS idx_investments_date ON investments (invested_on);
CREATE INDEX IF NOT EXISTS idx_revenues_date ON revenues (received_on);

INSERT OR IGNORE INTO expense_categories (id, name, sort_order, created_at) VALUES
  ('cat-power', 'Power', 10, '2026-01-01T00:00:00.000Z'),
  ('cat-rent', 'Rent', 20, '2026-01-01T00:00:00.000Z'),
  ('cat-equipment', 'Equipment', 30, '2026-01-01T00:00:00.000Z'),
  ('cat-maintenance', 'Maintenance', 40, '2026-01-01T00:00:00.000Z'),
  ('cat-insurance', 'Insurance', 50, '2026-01-01T00:00:00.000Z'),
  ('cat-supplies', 'Supplies', 60, '2026-01-01T00:00:00.000Z'),
  ('cat-other', 'Other', 70, '2026-01-01T00:00:00.000Z');

INSERT OR IGNORE INTO revenue_components (id, name, sort_order, created_at) VALUES
  ('rev-charging', 'Charging', 10, '2026-01-01T00:00:00.000Z'),
  ('rev-memberships', 'Memberships', 20, '2026-01-01T00:00:00.000Z'),
  ('rev-other', 'Other', 30, '2026-01-01T00:00:00.000Z');

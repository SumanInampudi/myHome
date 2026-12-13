CREATE TABLE IF NOT EXISTS charge_sessions (
  id TEXT PRIMARY KEY,
  session_on TEXT NOT NULL,
  energy_wh INTEGER NOT NULL CHECK (energy_wh >= 0),
  minutes INTEGER NOT NULL CHECK (minutes >= 0),
  amount_cents INTEGER NOT NULL CHECK (amount_cents >= 0),
  charger TEXT,
  note TEXT NOT NULL DEFAULT '',
  revenue_id TEXT,
  entered_by_name TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_charge_sessions_day ON charge_sessions (session_on);

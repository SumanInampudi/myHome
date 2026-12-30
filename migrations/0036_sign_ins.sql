ALTER TABLE users ADD COLUMN last_login_at TEXT;
CREATE TABLE IF NOT EXISTS sign_ins (
  session_id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  device TEXT NOT NULL,
  browser TEXT NOT NULL,
  kind TEXT NOT NULL,
  place TEXT NOT NULL DEFAULT '',
  signed_in_at TEXT NOT NULL,
  last_active_at TEXT NOT NULL,
  ended_at TEXT,
  ended_how TEXT,
  ended_by_name TEXT
);
CREATE INDEX IF NOT EXISTS idx_sign_ins_user ON sign_ins (user_id, signed_in_at);

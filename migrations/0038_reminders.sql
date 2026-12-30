CREATE TABLE IF NOT EXISTS reminders (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  due_on TEXT NOT NULL,
  anchor_day INTEGER NOT NULL,
  repeat_every TEXT NOT NULL DEFAULT 'none' CHECK (repeat_every IN ('none', 'monthly', 'yearly')),
  assignee_id TEXT,
  snoozed_until TEXT,
  done_at TEXT,
  done_by TEXT,
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_reminders_due ON reminders (due_on);

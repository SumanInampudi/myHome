CREATE TABLE IF NOT EXISTS month_closes (
  month TEXT PRIMARY KEY,
  closed_by_name TEXT NOT NULL,
  closed_at TEXT NOT NULL,
  is_closed INTEGER NOT NULL
);

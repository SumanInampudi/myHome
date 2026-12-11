CREATE TABLE IF NOT EXISTS activity (
  id TEXT PRIMARY KEY,
  entity_kind TEXT NOT NULL CHECK (entity_kind IN ('expense', 'investment', 'revenue')),
  entity_id TEXT NOT NULL,
  actor_name TEXT NOT NULL,
  action TEXT NOT NULL CHECK (action IN ('created', 'updated')),
  detail TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_activity_entity ON activity (entity_kind, entity_id, created_at);

INSERT INTO activity (id, entity_kind, entity_id, actor_name, action, detail, created_at)
SELECT 'seed-expense-' || e.id, 'expense', e.id, u.name, 'created', 'Created this expense.', e.created_at
FROM expenses e
JOIN users u ON u.id = e.entered_by
WHERE NOT EXISTS (SELECT 1 FROM activity a WHERE a.entity_kind = 'expense' AND a.entity_id = e.id);

INSERT INTO activity (id, entity_kind, entity_id, actor_name, action, detail, created_at)
SELECT 'seed-investment-' || i.id, 'investment', i.id, u.name, 'created', 'Created this investment.', i.created_at
FROM investments i
JOIN users u ON u.id = i.entered_by
WHERE NOT EXISTS (SELECT 1 FROM activity a WHERE a.entity_kind = 'investment' AND a.entity_id = i.id);

INSERT INTO activity (id, entity_kind, entity_id, actor_name, action, detail, created_at)
SELECT 'seed-revenue-' || r.id, 'revenue', r.id, u.name, 'created', 'Created this revenue.', r.created_at
FROM revenues r
JOIN users u ON u.id = r.entered_by
WHERE NOT EXISTS (SELECT 1 FROM activity a WHERE a.entity_kind = 'revenue' AND a.entity_id = r.id);

CREATE TABLE IF NOT EXISTS achievement_catalog (
  id TEXT PRIMARY KEY,
  category TEXT NOT NULL CHECK (category IN ('Trials', 'Arenas', 'Dungeons')),
  name TEXT NOT NULL COLLATE NOCASE,
  details TEXT NOT NULL,
  created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  created TEXT NOT NULL,
  UNIQUE (category, name)
);

CREATE TABLE IF NOT EXISTS achievements (
  id TEXT PRIMARY KEY,
  character_id TEXT NOT NULL REFERENCES characters(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  scope TEXT NOT NULL CHECK (scope IN ('Account-wide', 'Character-specific', 'Unknown')),
  notes TEXT NOT NULL DEFAULT '',
  updated TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS achievements_character ON achievements(character_id);

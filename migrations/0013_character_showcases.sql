CREATE TABLE IF NOT EXISTS character_showcases (
  id TEXT PRIMARY KEY,
  character_id TEXT NOT NULL REFERENCES characters(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('crafting', 'collection')),
  name TEXT NOT NULL,
  scope TEXT NOT NULL CHECK (scope IN ('Account-wide', 'Character-specific', 'Unknown')),
  notes TEXT NOT NULL DEFAULT '',
  updated TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS character_showcases_character ON character_showcases(character_id, kind);

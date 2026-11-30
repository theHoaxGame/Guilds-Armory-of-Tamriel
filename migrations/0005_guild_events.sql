CREATE TABLE IF NOT EXISTS guild_events (
  id TEXT PRIMARY KEY,
  guild_id TEXT NOT NULL REFERENCES guilds(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  starts_at TEXT NOT NULL,
  capacity INTEGER NOT NULL CHECK (capacity BETWEEN 1 AND 100),
  created TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS guild_events_guild ON guild_events(guild_id, starts_at);
CREATE TABLE IF NOT EXISTS event_registrations (
  sequence INTEGER PRIMARY KEY AUTOINCREMENT,
  event_id TEXT NOT NULL REFERENCES guild_events(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('Damage', 'Tank', 'Healer', 'Flexible')),
  created TEXT NOT NULL,
  UNIQUE (event_id, user_id)
);

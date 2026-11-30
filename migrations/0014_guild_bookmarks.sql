CREATE TABLE IF NOT EXISTS guild_bookmarks (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  guild_id TEXT NOT NULL REFERENCES guilds(id) ON DELETE CASCADE,
  created TEXT NOT NULL,
  PRIMARY KEY (user_id, guild_id)
);

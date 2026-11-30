ALTER TABLE guilds ADD COLUMN featured INTEGER NOT NULL DEFAULT 0 CHECK (featured IN (0,1));
ALTER TABLE guilds ADD COLUMN featured_by TEXT REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE guilds ADD COLUMN featured_at TEXT;
ALTER TABLE guild_events ADD COLUMN featured INTEGER NOT NULL DEFAULT 0 CHECK (featured IN (0,1));
ALTER TABLE guild_events ADD COLUMN featured_by TEXT REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE guild_events ADD COLUMN featured_at TEXT;
ALTER TABLE discord_communities ADD COLUMN featured INTEGER NOT NULL DEFAULT 0 CHECK (featured IN (0,1));
ALTER TABLE discord_communities ADD COLUMN featured_by TEXT REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE discord_communities ADD COLUMN featured_at TEXT;
CREATE TABLE featured_audit (
  id INTEGER PRIMARY KEY AUTOINCREMENT, actor_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  listing_type TEXT NOT NULL, listing_id TEXT NOT NULL, featured INTEGER NOT NULL CHECK (featured IN (0,1)), created TEXT NOT NULL
);
CREATE TRIGGER featured_guild_audit AFTER UPDATE OF featured ON guilds WHEN OLD.featured != NEW.featured BEGIN
  INSERT INTO featured_audit (actor_id,listing_type,listing_id,featured,created) VALUES (NEW.featured_by,'guild',NEW.id,NEW.featured,NEW.featured_at);
END;
CREATE TRIGGER featured_event_audit AFTER UPDATE OF featured ON guild_events WHEN OLD.featured != NEW.featured BEGIN
  INSERT INTO featured_audit (actor_id,listing_type,listing_id,featured,created) VALUES (NEW.featured_by,'event',NEW.id,NEW.featured,NEW.featured_at);
END;
CREATE TRIGGER featured_discord_audit AFTER UPDATE OF featured ON discord_communities WHEN OLD.featured != NEW.featured BEGIN
  INSERT INTO featured_audit (actor_id,listing_type,listing_id,featured,created) VALUES (NEW.featured_by,'discord',NEW.id,NEW.featured,NEW.featured_at);
END;

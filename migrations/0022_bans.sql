CREATE TABLE IF NOT EXISTS user_bans (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  active INTEGER NOT NULL CHECK (active IN (0,1)),
  reason TEXT NOT NULL,
  updated_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS ip_bans (
  address TEXT PRIMARY KEY,
  active INTEGER NOT NULL CHECK (active IN (0,1)),
  reason TEXT NOT NULL,
  updated_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS ban_audit (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  kind TEXT NOT NULL CHECK (kind IN ('account','ip')),
  subject TEXT NOT NULL,
  active INTEGER NOT NULL CHECK (active IN (0,1)),
  reason TEXT NOT NULL,
  actor_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  created TEXT NOT NULL
);
CREATE TRIGGER IF NOT EXISTS user_bans_insert AFTER INSERT ON user_bans BEGIN
  INSERT INTO ban_audit (kind,subject,active,reason,actor_id,created) VALUES ('account',NEW.user_id,NEW.active,NEW.reason,NEW.updated_by,NEW.updated_at);
  DELETE FROM sessions WHERE user_id=NEW.user_id AND NEW.active=1;
END;
CREATE TRIGGER IF NOT EXISTS user_bans_update AFTER UPDATE ON user_bans BEGIN
  INSERT INTO ban_audit (kind,subject,active,reason,actor_id,created) VALUES ('account',NEW.user_id,NEW.active,NEW.reason,NEW.updated_by,NEW.updated_at);
  DELETE FROM sessions WHERE user_id=NEW.user_id AND NEW.active=1;
END;
CREATE TRIGGER IF NOT EXISTS ip_bans_insert AFTER INSERT ON ip_bans BEGIN
  INSERT INTO ban_audit (kind,subject,active,reason,actor_id,created) VALUES ('ip',NEW.address,NEW.active,NEW.reason,NEW.updated_by,NEW.updated_at);
END;
CREATE TRIGGER IF NOT EXISTS ip_bans_update AFTER UPDATE ON ip_bans BEGIN
  INSERT INTO ban_audit (kind,subject,active,reason,actor_id,created) VALUES ('ip',NEW.address,NEW.active,NEW.reason,NEW.updated_by,NEW.updated_at);
END;

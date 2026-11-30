CREATE TABLE IF NOT EXISTS staff_access (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  rank TEXT NOT NULL CHECK (rank IN ('owner', 'administrator', 'moderator', 'member')),
  manage_users INTEGER NOT NULL DEFAULT 0 CHECK (manage_users IN (0, 1)),
  review_reports INTEGER NOT NULL DEFAULT 0 CHECK (review_reports IN (0, 1)),
  updated_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  updated_at TEXT NOT NULL,
  CHECK (rank != 'member' OR (manage_users = 0 AND review_reports = 0)),
  CHECK (rank != 'moderator' OR manage_users = 0)
);
INSERT OR IGNORE INTO staff_access (user_id, rank, manage_users, review_reports, updated_at)
  SELECT user_id, 'moderator', 0, 1, strftime('%Y-%m-%dT%H:%M:%fZ', 'now') FROM moderators;
DELETE FROM moderators;
CREATE TABLE IF NOT EXISTS staff_audit (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  actor_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  target_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  rank TEXT NOT NULL,
  manage_users INTEGER NOT NULL,
  review_reports INTEGER NOT NULL,
  created TEXT NOT NULL
);
CREATE TRIGGER IF NOT EXISTS staff_access_insert_audit AFTER INSERT ON staff_access
WHEN NEW.updated_by IS NOT NULL
BEGIN
  INSERT INTO staff_audit (actor_id, target_id, rank, manage_users, review_reports, created)
  VALUES (NEW.updated_by, NEW.user_id, NEW.rank, NEW.manage_users, NEW.review_reports, NEW.updated_at);
END;
CREATE TRIGGER IF NOT EXISTS staff_access_update_audit AFTER UPDATE ON staff_access
WHEN NEW.updated_by IS NOT NULL
BEGIN
  INSERT INTO staff_audit (actor_id, target_id, rank, manage_users, review_reports, created)
  VALUES (NEW.updated_by, NEW.user_id, NEW.rank, NEW.manage_users, NEW.review_reports, NEW.updated_at);
END;

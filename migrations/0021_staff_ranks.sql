CREATE TABLE staff_access_new (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  rank TEXT NOT NULL CHECK (rank IN ('owner', 'administrator', 'web_admin', 'senior_moderator', 'moderator', 'steward', 'member')),
  manage_users INTEGER NOT NULL DEFAULT 0 CHECK (manage_users IN (0, 1)),
  review_reports INTEGER NOT NULL DEFAULT 0 CHECK (review_reports IN (0, 1)),
  moderate_content INTEGER NOT NULL DEFAULT 0 CHECK (moderate_content IN (0, 1)),
  updated_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  updated_at TEXT NOT NULL,
  CHECK (rank != 'member' OR (manage_users = 0 AND review_reports = 0 AND moderate_content = 0)),
  CHECK (rank IN ('owner', 'administrator', 'web_admin') OR manage_users = 0),
  CHECK (moderate_content = 0 OR review_reports = 1)
);
INSERT INTO staff_access_new (user_id, rank, manage_users, review_reports, moderate_content, updated_by, updated_at)
  SELECT user_id, rank, manage_users, review_reports, moderate_content, updated_by, updated_at FROM staff_access;
DROP TABLE staff_access;
ALTER TABLE staff_access_new RENAME TO staff_access;
CREATE TRIGGER staff_access_insert_audit AFTER INSERT ON staff_access WHEN NEW.updated_by IS NOT NULL BEGIN
  INSERT INTO staff_audit (actor_id, target_id, rank, manage_users, review_reports, moderate_content, created)
  VALUES (NEW.updated_by, NEW.user_id, NEW.rank, NEW.manage_users, NEW.review_reports, NEW.moderate_content, NEW.updated_at);
END;
CREATE TRIGGER staff_access_update_audit AFTER UPDATE ON staff_access WHEN NEW.updated_by IS NOT NULL BEGIN
  INSERT INTO staff_audit (actor_id, target_id, rank, manage_users, review_reports, moderate_content, created)
  VALUES (NEW.updated_by, NEW.user_id, NEW.rank, NEW.manage_users, NEW.review_reports, NEW.moderate_content, NEW.updated_at);
END;

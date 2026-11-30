ALTER TABLE staff_access ADD COLUMN moderate_content INTEGER NOT NULL DEFAULT 0 CHECK (moderate_content IN (0, 1));
ALTER TABLE staff_audit ADD COLUMN moderate_content INTEGER NOT NULL DEFAULT 0;
DROP TRIGGER staff_access_insert_audit;
DROP TRIGGER staff_access_update_audit;
CREATE TRIGGER staff_access_insert_audit AFTER INSERT ON staff_access WHEN NEW.updated_by IS NOT NULL BEGIN
  INSERT INTO staff_audit (actor_id, target_id, rank, manage_users, review_reports, moderate_content, created)
  VALUES (NEW.updated_by, NEW.user_id, NEW.rank, NEW.manage_users, NEW.review_reports, NEW.moderate_content, NEW.updated_at);
END;
CREATE TRIGGER staff_access_update_audit AFTER UPDATE ON staff_access WHEN NEW.updated_by IS NOT NULL BEGIN
  INSERT INTO staff_audit (actor_id, target_id, rank, manage_users, review_reports, moderate_content, created)
  VALUES (NEW.updated_by, NEW.user_id, NEW.rank, NEW.manage_users, NEW.review_reports, NEW.moderate_content, NEW.updated_at);
END;
CREATE TRIGGER staff_content_permission_insert BEFORE INSERT ON staff_access
WHEN NEW.moderate_content=1 AND (NEW.rank='member' OR NEW.review_reports=0) BEGIN
  SELECT RAISE(ABORT, 'invalid_content_permission');
END;
CREATE TRIGGER staff_content_permission_update BEFORE UPDATE ON staff_access
WHEN NEW.moderate_content=1 AND (NEW.rank='member' OR NEW.review_reports=0) BEGIN
  SELECT RAISE(ABORT, 'invalid_content_permission');
END;

CREATE TABLE moderation_holds (
  id TEXT PRIMARY KEY,
  content_type TEXT NOT NULL CHECK (content_type IN ('character', 'guild', 'discord')),
  content_id TEXT NOT NULL,
  subject_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  report_id TEXT REFERENCES content_reports(id) ON DELETE SET NULL,
  actor_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  reason TEXT NOT NULL,
  created TEXT NOT NULL,
  released_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  released TEXT,
  release_reason TEXT
);
CREATE UNIQUE INDEX moderation_holds_active ON moderation_holds(content_type, content_id) WHERE released IS NULL;
CREATE INDEX moderation_holds_subject ON moderation_holds(subject_id, released);
CREATE TRIGGER moderation_hide_character AFTER INSERT ON moderation_holds
WHEN NEW.content_type='character' AND NEW.released IS NULL BEGIN
  UPDATE characters SET is_public=0 WHERE id=NEW.content_id AND owner_id=NEW.subject_id;
END;
CREATE TRIGGER moderation_hide_guild AFTER INSERT ON moderation_holds
WHEN NEW.content_type='guild' AND NEW.released IS NULL BEGIN
  UPDATE guilds SET is_public=0 WHERE id=NEW.content_id AND owner_id=NEW.subject_id;
END;
CREATE TRIGGER moderation_hide_discord AFTER INSERT ON moderation_holds
WHEN NEW.content_type='discord' AND NEW.released IS NULL BEGIN
  UPDATE discord_communities SET is_public=0 WHERE id=NEW.content_id AND owner_id=NEW.subject_id;
END;
CREATE TRIGGER moderation_block_character BEFORE UPDATE OF is_public ON characters
WHEN NEW.is_public=1 AND EXISTS (SELECT 1 FROM moderation_holds WHERE content_type='character' AND content_id=NEW.id AND released IS NULL) BEGIN
  SELECT RAISE(ABORT, 'content_on_hold');
END;
CREATE TRIGGER moderation_block_guild BEFORE UPDATE OF is_public ON guilds
WHEN NEW.is_public=1 AND EXISTS (SELECT 1 FROM moderation_holds WHERE content_type='guild' AND content_id=NEW.id AND released IS NULL) BEGIN
  SELECT RAISE(ABORT, 'content_on_hold');
END;
CREATE TRIGGER moderation_block_discord BEFORE UPDATE OF is_public ON discord_communities
WHEN NEW.is_public=1 AND EXISTS (SELECT 1 FROM moderation_holds WHERE content_type='discord' AND content_id=NEW.id AND released IS NULL) BEGIN
  SELECT RAISE(ABORT, 'content_on_hold');
END;

CREATE TABLE discord_communities (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  invite TEXT NOT NULL,
  platform TEXT NOT NULL,
  region TEXT NOT NULL,
  is_public INTEGER NOT NULL DEFAULT 0 CHECK (is_public IN (0, 1)),
  updated TEXT NOT NULL
);
CREATE INDEX discord_communities_public ON discord_communities(is_public, name);

CREATE TABLE content_reports_new (
  id TEXT PRIMARY KEY,
  reporter_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  subject_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  content_type TEXT NOT NULL CHECK (content_type IN ('character', 'guild', 'group', 'discord')),
  content_id TEXT NOT NULL,
  title TEXT NOT NULL,
  snapshot TEXT NOT NULL,
  reason TEXT NOT NULL,
  created TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'Pending' CHECK (status IN ('Pending', 'Reviewed', 'Dismissed')),
  reviewer_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  reviewed TEXT
);
INSERT INTO content_reports_new SELECT * FROM content_reports;
DROP TABLE content_reports;
ALTER TABLE content_reports_new RENAME TO content_reports;
CREATE INDEX content_reports_queue ON content_reports(status, created);
CREATE UNIQUE INDEX content_reports_pending
  ON content_reports(reporter_id, content_type, content_id) WHERE status='Pending';

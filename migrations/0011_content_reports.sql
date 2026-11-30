CREATE TABLE IF NOT EXISTS content_reports (
  id TEXT PRIMARY KEY,
  reporter_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  subject_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  content_type TEXT NOT NULL CHECK (content_type IN ('character', 'guild', 'group')),
  content_id TEXT NOT NULL,
  title TEXT NOT NULL,
  snapshot TEXT NOT NULL,
  reason TEXT NOT NULL,
  created TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'Pending' CHECK (status IN ('Pending', 'Reviewed', 'Dismissed')),
  reviewer_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  reviewed TEXT
);
CREATE INDEX IF NOT EXISTS content_reports_queue ON content_reports(status, created);
CREATE UNIQUE INDEX IF NOT EXISTS content_reports_pending
  ON content_reports(reporter_id, content_type, content_id) WHERE status='Pending';

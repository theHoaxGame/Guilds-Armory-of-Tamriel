CREATE TABLE IF NOT EXISTS moderators (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS message_reports (
  id TEXT PRIMARY KEY,
  message_id TEXT NOT NULL UNIQUE,
  reporter_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  sender_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  message_body TEXT NOT NULL,
  reason TEXT NOT NULL,
  created TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'Pending' CHECK (status IN ('Pending', 'Reviewed', 'Dismissed')),
  reviewer_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  reviewed TEXT
);
CREATE INDEX IF NOT EXISTS message_reports_queue ON message_reports(status, created);
CREATE TABLE IF NOT EXISTS report_attempts (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  window INTEGER NOT NULL,
  attempts INTEGER NOT NULL
);

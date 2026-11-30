CREATE TABLE IF NOT EXISTS user_two_factor (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  secret TEXT NOT NULL,
  enabled INTEGER NOT NULL DEFAULT 0 CHECK (enabled IN (0, 1)),
  pending_csrf TEXT,
  pending_until INTEGER,
  last_counter INTEGER NOT NULL DEFAULT -1
);
CREATE TABLE IF NOT EXISTS two_factor_attempts (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  window INTEGER NOT NULL,
  attempts INTEGER NOT NULL
);

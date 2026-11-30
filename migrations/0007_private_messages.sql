CREATE TABLE IF NOT EXISTS private_messages (
  id TEXT PRIMARY KEY,
  sender_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  recipient_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  body TEXT NOT NULL,
  sent_at TEXT NOT NULL,
  read_at TEXT
);
CREATE INDEX IF NOT EXISTS private_messages_inbox ON private_messages(recipient_id, read_at, sent_at);
CREATE INDEX IF NOT EXISTS private_messages_sender ON private_messages(sender_id, sent_at);
CREATE TABLE IF NOT EXISTS message_blocks (
  blocker_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  blocked_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  PRIMARY KEY (blocker_id, blocked_id)
);
CREATE TABLE IF NOT EXISTS message_attempts (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  window INTEGER NOT NULL,
  attempts INTEGER NOT NULL
);

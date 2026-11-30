CREATE TABLE IF NOT EXISTS character_trial_progress (
  character_id TEXT PRIMARY KEY REFERENCES characters(id) ON DELETE CASCADE,
  completed TEXT NOT NULL DEFAULT '[]',
  updated TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS guild_applications (
  id TEXT PRIMARY KEY,
  guild_id TEXT NOT NULL REFERENCES guilds(id) ON DELETE CASCADE,
  applicant_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  message TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('Pending', 'Accepted', 'Declined', 'Withdrawn')),
  created TEXT NOT NULL,
  updated TEXT NOT NULL,
  UNIQUE (guild_id, applicant_id)
);
CREATE INDEX IF NOT EXISTS guild_applications_guild ON guild_applications(guild_id, status);
CREATE INDEX IF NOT EXISTS guild_applications_applicant ON guild_applications(applicant_id);

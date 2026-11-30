PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  username TEXT NOT NULL COLLATE NOCASE UNIQUE,
  password_hash TEXT NOT NULL,
  discord TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  csrf TEXT NOT NULL,
  expires INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS characters (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  account_name TEXT NOT NULL,
  platform TEXT NOT NULL,
  region TEXT NOT NULL,
  alliance TEXT NOT NULL,
  class TEXT NOT NULL,
  race TEXT NOT NULL,
  title TEXT NOT NULL DEFAULT '',
  level INTEGER NOT NULL DEFAULT 50,
  champion_points INTEGER NOT NULL DEFAULT 0,
  mundus TEXT NOT NULL DEFAULT '',
  health INTEGER NOT NULL DEFAULT 0,
  magicka INTEGER NOT NULL DEFAULT 0,
  stamina INTEGER NOT NULL DEFAULT 0,
  portrait TEXT NOT NULL DEFAULT '',
  is_public INTEGER NOT NULL DEFAULT 0,
  updated TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS builds (
  id TEXT PRIMARY KEY,
  character_id TEXT NOT NULL REFERENCES characters(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT '',
  skills TEXT NOT NULL DEFAULT '',
  champion_points TEXT NOT NULL DEFAULT '',
  mundus TEXT NOT NULL DEFAULT '',
  food TEXT NOT NULL DEFAULT '',
  potions TEXT NOT NULL DEFAULT '',
  consumables TEXT NOT NULL DEFAULT '',
  attributes TEXT NOT NULL DEFAULT '',
  rotation TEXT NOT NULL DEFAULT '',
  strategy TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  updated TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS equipment (
  id TEXT PRIMARY KEY,
  character_id TEXT NOT NULL REFERENCES characters(id) ON DELETE CASCADE,
  build_id TEXT REFERENCES builds(id) ON DELETE CASCADE,
  slot TEXT NOT NULL,
  name TEXT NOT NULL,
  set_name TEXT NOT NULL DEFAULT '',
  item_type TEXT NOT NULL DEFAULT '',
  quality TEXT NOT NULL DEFAULT '',
  trait TEXT NOT NULL DEFAULT '',
  enchantment TEXT NOT NULL DEFAULT '',
  details TEXT NOT NULL DEFAULT '',
  two_handed INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS guilds (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL COLLATE NOCASE UNIQUE,
  description TEXT NOT NULL DEFAULT '',
  platform TEXT NOT NULL,
  region TEXT NOT NULL,
  alliance TEXT NOT NULL,
  member_count INTEGER NOT NULL DEFAULT 0,
  activity TEXT NOT NULL DEFAULT 'Moderate',
  recruitment TEXT NOT NULL DEFAULT 'Open',
  language TEXT NOT NULL DEFAULT 'English',
  voice_required INTEGER NOT NULL DEFAULT 0,
  beginner_friendly INTEGER NOT NULL DEFAULT 0,
  min_cp INTEGER NOT NULL DEFAULT 0,
  discord TEXT NOT NULL DEFAULT '',
  website TEXT NOT NULL DEFAULT '',
  accent TEXT NOT NULL DEFAULT '#d8b77c',
  is_public INTEGER NOT NULL DEFAULT 1,
  updated TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS guild_focuses (
  guild_id TEXT NOT NULL REFERENCES guilds(id) ON DELETE CASCADE,
  focus TEXT NOT NULL,
  PRIMARY KEY (guild_id, focus)
);

CREATE INDEX IF NOT EXISTS characters_public ON characters(is_public, name);
CREATE INDEX IF NOT EXISTS guilds_public ON guilds(is_public, name);

'use strict';

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');

const sharedSlots = ['Head', 'Shoulders', 'Chest', 'Hands', 'Waist', 'Legs', 'Feet', 'Neck', 'Ring 1', 'Ring 2'];
const weaponSlots = ['Front main hand', 'Front off hand', 'Back main hand', 'Back off hand'];
const slots = [...sharedSlots, ...weaponSlots];
const platforms = ['PC/Mac', 'PlayStation', 'Xbox'];
const regions = ['NA', 'EU'];
const alliances = ['Aldmeri Dominion', 'Daggerfall Covenant', 'Ebonheart Pact'];
const classes = ['Arcanist', 'Dragonknight', 'Necromancer', 'Nightblade', 'Sorcerer', 'Templar', 'Warden'];
const races = ['Altmer', 'Argonian', 'Bosmer', 'Breton', 'Dunmer', 'Imperial', 'Khajiit', 'Nord', 'Orc', 'Redguard'];
const guildPlatforms = ['PC/Mac', 'Xbox', 'PlayStation'];
const serverRegions = ['North America', 'Europe'];
const guildFocuses = ['PvE', 'PvP', 'Trials', 'Dungeons', 'Housing', 'Trading', 'Crafting', 'Social', 'Roleplaying', 'Antiquities', 'Achievement Hunting', 'Fishing', 'New Player Friendly', 'Casual', 'Hardcore / Competitive'];
const activityLevels = ['Low', 'Moderate', 'Active', 'Very Active'];
const eventRoles = ['Damage', 'Tank', 'Healer', 'Flexible'];
const languages = ['English', 'German', 'French', 'Spanish', 'Dutch', 'Italian', 'Polish', 'Russian', 'Portuguese', 'Japanese', 'Chinese'];
const maxBody = 64 * 1024;
const groupRetentionMs = 12 * 60 * 60 * 1000;
const groupExpiryNotice = '<p class="muted">Groups and their registrations become unavailable 12 hours after the scheduled start and are deleted by periodic cleanup.</p>';
function groupCutoff() { return new Date(Date.now() - groupRetentionMs).toISOString(); }
function cleanupGroups(db) {
  return db.prepare('DELETE FROM groups WHERE id IN (SELECT id FROM groups WHERE starts_at <= ? ORDER BY starts_at LIMIT 100)').run(groupCutoff());
}
const sessionAge = 7 * 24 * 60 * 60;
const buildCategories = ['Trial DPS', 'Dungeon DPS', 'Solo PvE', 'Tank', 'Healer', 'PvP', 'Battlegrounds', 'Cyrodiil', 'Infinite Archive', 'Overland'];

function openDatabase(filename) {
  const db = new DatabaseSync(filename);
  db.exec(`PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY, username TEXT NOT NULL COLLATE NOCASE UNIQUE,
      password_hash TEXT NOT NULL, discord TEXT NOT NULL DEFAULT ''
    );
    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      csrf TEXT NOT NULL, expires INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS characters (
      id TEXT PRIMARY KEY, owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      name TEXT NOT NULL, account_name TEXT NOT NULL, platform TEXT NOT NULL, region TEXT NOT NULL,
      alliance TEXT NOT NULL, class TEXT NOT NULL, race TEXT NOT NULL,
      title TEXT NOT NULL DEFAULT '', level INTEGER NOT NULL DEFAULT 50,
      champion_points INTEGER NOT NULL DEFAULT 0, mundus TEXT NOT NULL DEFAULT '',
      health INTEGER NOT NULL DEFAULT 0, magicka INTEGER NOT NULL DEFAULT 0, stamina INTEGER NOT NULL DEFAULT 0,
      portrait TEXT NOT NULL DEFAULT '',
      is_public INTEGER NOT NULL DEFAULT 0, updated TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS characters_public ON characters(is_public, name);
    CREATE TABLE IF NOT EXISTS builds (
      id TEXT PRIMARY KEY, character_id TEXT NOT NULL REFERENCES characters(id) ON DELETE CASCADE,
      name TEXT NOT NULL, skills TEXT NOT NULL, champion_points TEXT NOT NULL,
      consumables TEXT NOT NULL, rotation TEXT NOT NULL, notes TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT '', mundus TEXT NOT NULL DEFAULT '',
      food TEXT NOT NULL DEFAULT '', potions TEXT NOT NULL DEFAULT '',
      attributes TEXT NOT NULL DEFAULT '', strategy TEXT NOT NULL DEFAULT '',
      updated TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS equipment (
      id TEXT PRIMARY KEY, character_id TEXT NOT NULL REFERENCES characters(id) ON DELETE CASCADE,
      build_id TEXT REFERENCES builds(id) ON DELETE CASCADE, slot TEXT NOT NULL, name TEXT NOT NULL,
      set_name TEXT NOT NULL, item_type TEXT NOT NULL, quality TEXT NOT NULL,
      trait TEXT NOT NULL, enchantment TEXT NOT NULL, details TEXT NOT NULL, two_handed INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS achievements (
      id TEXT PRIMARY KEY, character_id TEXT NOT NULL REFERENCES characters(id) ON DELETE CASCADE,
      name TEXT NOT NULL, scope TEXT NOT NULL CHECK (scope IN ('Account-wide', 'Character-specific', 'Unknown')),
      notes TEXT NOT NULL DEFAULT '', updated TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS achievements_character ON achievements(character_id);
    CREATE TABLE IF NOT EXISTS character_trial_progress (
      character_id TEXT PRIMARY KEY REFERENCES characters(id) ON DELETE CASCADE,
      completed TEXT NOT NULL DEFAULT '[]', updated TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS character_showcases (
      id TEXT PRIMARY KEY, character_id TEXT NOT NULL REFERENCES characters(id) ON DELETE CASCADE,
      kind TEXT NOT NULL CHECK (kind IN ('crafting', 'collection')), name TEXT NOT NULL,
      scope TEXT NOT NULL CHECK (scope IN ('Account-wide', 'Character-specific', 'Unknown')),
      notes TEXT NOT NULL DEFAULT '', updated TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS character_showcases_character ON character_showcases(character_id, kind);
    CREATE UNIQUE INDEX IF NOT EXISTS equipment_current_slot ON equipment(character_id, slot) WHERE build_id IS NULL;
    CREATE UNIQUE INDEX IF NOT EXISTS equipment_build_slot ON equipment(build_id, slot) WHERE build_id IS NOT NULL;
    CREATE TABLE IF NOT EXISTS guilds (
      id TEXT PRIMARY KEY, owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      name TEXT NOT NULL COLLATE NOCASE UNIQUE, description TEXT NOT NULL DEFAULT '',
      platform TEXT NOT NULL, region TEXT NOT NULL, alliance TEXT NOT NULL,
      size INTEGER NOT NULL DEFAULT 0, member_count INTEGER NOT NULL DEFAULT 0,
      activity TEXT NOT NULL DEFAULT 'Moderate', recruitment TEXT NOT NULL DEFAULT 'Open',
      language TEXT NOT NULL DEFAULT 'English', voice_required INTEGER NOT NULL DEFAULT 0,
      beginner_friendly INTEGER NOT NULL DEFAULT 0, min_cp INTEGER NOT NULL DEFAULT 0,
      discord TEXT NOT NULL DEFAULT '', website TEXT NOT NULL DEFAULT '',
      accent TEXT NOT NULL DEFAULT '#d8b77c', is_public INTEGER NOT NULL DEFAULT 1,
      updated TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS guilds_public ON guilds(is_public, name);
    CREATE TABLE IF NOT EXISTS guild_bookmarks (
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      guild_id TEXT NOT NULL REFERENCES guilds(id) ON DELETE CASCADE,
      created TEXT NOT NULL, PRIMARY KEY (user_id, guild_id)
    );
    CREATE TABLE IF NOT EXISTS guild_focuses (
      guild_id TEXT NOT NULL REFERENCES guilds(id) ON DELETE CASCADE,
      focus TEXT NOT NULL,
      PRIMARY KEY (guild_id, focus)
    );
    CREATE TABLE IF NOT EXISTS guild_applications (
      id TEXT PRIMARY KEY, guild_id TEXT NOT NULL REFERENCES guilds(id) ON DELETE CASCADE,
      applicant_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      message TEXT NOT NULL, status TEXT NOT NULL CHECK (status IN ('Pending', 'Accepted', 'Declined', 'Withdrawn')),
      created TEXT NOT NULL, updated TEXT NOT NULL, UNIQUE (guild_id, applicant_id)
    );
    CREATE INDEX IF NOT EXISTS guild_applications_guild ON guild_applications(guild_id, status);
    CREATE INDEX IF NOT EXISTS guild_applications_applicant ON guild_applications(applicant_id);
    CREATE TABLE IF NOT EXISTS guild_events (
      id TEXT PRIMARY KEY, guild_id TEXT NOT NULL REFERENCES guilds(id) ON DELETE CASCADE,
      name TEXT NOT NULL, description TEXT NOT NULL DEFAULT '', starts_at TEXT NOT NULL,
      capacity INTEGER NOT NULL CHECK (capacity BETWEEN 1 AND 100), created TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS guild_events_guild ON guild_events(guild_id, starts_at);
    CREATE TABLE IF NOT EXISTS event_registrations (
      sequence INTEGER PRIMARY KEY AUTOINCREMENT,
      event_id TEXT NOT NULL REFERENCES guild_events(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      role TEXT NOT NULL CHECK (role IN ('Damage', 'Tank', 'Healer', 'Flexible')),
      created TEXT NOT NULL, UNIQUE (event_id, user_id)
    );
    CREATE TABLE IF NOT EXISTS groups (
      id TEXT PRIMARY KEY, owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      title TEXT NOT NULL, description TEXT NOT NULL DEFAULT '', platform TEXT NOT NULL,
      region TEXT NOT NULL, starts_at TEXT NOT NULL,
      capacity INTEGER NOT NULL CHECK (capacity BETWEEN 1 AND 100),
      is_open INTEGER NOT NULL DEFAULT 1 CHECK (is_open IN (0, 1)), created TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS groups_upcoming ON groups(starts_at, is_open);
    CREATE TABLE IF NOT EXISTS group_registrations (
      sequence INTEGER PRIMARY KEY AUTOINCREMENT,
      group_id TEXT NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      role TEXT NOT NULL CHECK (role IN ('Damage', 'Tank', 'Healer', 'Flexible')),
      created TEXT NOT NULL, UNIQUE (group_id, user_id)
    );
    CREATE TABLE IF NOT EXISTS private_messages (
      id TEXT PRIMARY KEY, sender_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      recipient_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      body TEXT NOT NULL, sent_at TEXT NOT NULL, read_at TEXT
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
      window INTEGER NOT NULL, attempts INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS moderators (
      user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE
    );
    CREATE TABLE IF NOT EXISTS message_reports (
      id TEXT PRIMARY KEY, message_id TEXT NOT NULL UNIQUE,
      reporter_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      sender_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      message_body TEXT NOT NULL, reason TEXT NOT NULL, created TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'Pending' CHECK (status IN ('Pending', 'Reviewed', 'Dismissed')),
      reviewer_id TEXT REFERENCES users(id) ON DELETE SET NULL, reviewed TEXT
    );
    CREATE INDEX IF NOT EXISTS message_reports_queue ON message_reports(status, created);
    CREATE TABLE IF NOT EXISTS report_attempts (
      user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      window INTEGER NOT NULL, attempts INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS recovery_codes (
      user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      token_hash TEXT NOT NULL UNIQUE, created TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS content_reports (
      id TEXT PRIMARY KEY, reporter_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      subject_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      content_type TEXT NOT NULL CHECK (content_type IN ('character', 'guild', 'group', 'discord')),
      content_id TEXT NOT NULL, title TEXT NOT NULL, snapshot TEXT NOT NULL, reason TEXT NOT NULL, created TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'Pending' CHECK (status IN ('Pending', 'Reviewed', 'Dismissed')),
      reviewer_id TEXT REFERENCES users(id) ON DELETE SET NULL, reviewed TEXT
    );
    CREATE INDEX IF NOT EXISTS content_reports_queue ON content_reports(status, created);
    CREATE UNIQUE INDEX IF NOT EXISTS content_reports_pending
      ON content_reports(reporter_id, content_type, content_id) WHERE status='Pending';
    CREATE TABLE IF NOT EXISTS staff_access (
      user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      rank TEXT NOT NULL CHECK (rank IN ('owner', 'administrator', 'moderator', 'member')),
      manage_users INTEGER NOT NULL DEFAULT 0 CHECK (manage_users IN (0, 1)),
      review_reports INTEGER NOT NULL DEFAULT 0 CHECK (review_reports IN (0, 1)),
      updated_by TEXT REFERENCES users(id) ON DELETE SET NULL, updated_at TEXT NOT NULL,
      CHECK (rank != 'member' OR (manage_users = 0 AND review_reports = 0)),
      CHECK (rank != 'moderator' OR manage_users = 0)
    );
    INSERT OR IGNORE INTO staff_access (user_id, rank, manage_users, review_reports, updated_at)
      SELECT user_id, 'moderator', 0, 1, strftime('%Y-%m-%dT%H:%M:%fZ', 'now') FROM moderators;
    DELETE FROM moderators;
    CREATE TABLE IF NOT EXISTS staff_audit (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      actor_id TEXT REFERENCES users(id) ON DELETE SET NULL, target_id TEXT REFERENCES users(id) ON DELETE SET NULL,
      rank TEXT NOT NULL, manage_users INTEGER NOT NULL, review_reports INTEGER NOT NULL, created TEXT NOT NULL
    );
    CREATE TRIGGER IF NOT EXISTS staff_access_insert_audit AFTER INSERT ON staff_access WHEN NEW.updated_by IS NOT NULL BEGIN
      INSERT INTO staff_audit (actor_id, target_id, rank, manage_users, review_reports, created)
      VALUES (NEW.updated_by, NEW.user_id, NEW.rank, NEW.manage_users, NEW.review_reports, NEW.updated_at);
    END;
    CREATE TRIGGER IF NOT EXISTS staff_access_update_audit AFTER UPDATE ON staff_access WHEN NEW.updated_by IS NOT NULL BEGIN
      INSERT INTO staff_audit (actor_id, target_id, rank, manage_users, review_reports, created)
      VALUES (NEW.updated_by, NEW.user_id, NEW.rank, NEW.manage_users, NEW.review_reports, NEW.updated_at);
    END;
    `);
  const characterColumns = [
    ['title', 'TEXT NOT NULL DEFAULT ""'], ['level', 'INTEGER NOT NULL DEFAULT 50'],
    ['champion_points', 'INTEGER NOT NULL DEFAULT 0'], ['mundus', 'TEXT NOT NULL DEFAULT ""'],
    ['health', 'INTEGER NOT NULL DEFAULT 0'], ['magicka', 'INTEGER NOT NULL DEFAULT 0'],
    ['stamina', 'INTEGER NOT NULL DEFAULT 0'], ['portrait', 'TEXT NOT NULL DEFAULT ""']
  ];
  for (const [name, type] of characterColumns) {
    if (!db.prepare('PRAGMA table_info(characters)').all().some(column => column.name === name)) db.exec(`ALTER TABLE characters ADD COLUMN ${name} ${type}`);
  }
  const buildColumns = [
    ['category', 'TEXT NOT NULL DEFAULT ""'], ['mundus', 'TEXT NOT NULL DEFAULT ""'],
    ['food', 'TEXT NOT NULL DEFAULT ""'], ['potions', 'TEXT NOT NULL DEFAULT ""'],
    ['attributes', 'TEXT NOT NULL DEFAULT ""'], ['strategy', 'TEXT NOT NULL DEFAULT ""']
  ];
  for (const [name, type] of buildColumns) {
    if (!db.prepare('PRAGMA table_info(builds)').all().some(column => column.name === name)) db.exec(`ALTER TABLE builds ADD COLUMN ${name} ${type}`);
  }
  for (const name of ['house_name', 'house_visit']) {
    if (!db.prepare('PRAGMA table_info(guilds)').all().some(column => column.name === name)) db.exec(`ALTER TABLE guilds ADD COLUMN ${name} TEXT NOT NULL DEFAULT ''`);
  }
  if (!db.prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='content_reports'").get().sql.includes("'discord'")) {
    db.exec('BEGIN');
    try { db.exec(fs.readFileSync(path.join(__dirname, 'migrations', '0015_discord_directory.sql'), 'utf8')); db.exec('COMMIT'); }
    catch (error) { db.exec('ROLLBACK'); throw error; }
  } else {
    db.exec(`CREATE TABLE IF NOT EXISTS discord_communities (
      id TEXT PRIMARY KEY, owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      name TEXT NOT NULL, description TEXT NOT NULL DEFAULT '', invite TEXT NOT NULL,
      platform TEXT NOT NULL, region TEXT NOT NULL, is_public INTEGER NOT NULL DEFAULT 0 CHECK (is_public IN (0, 1)),
      updated TEXT NOT NULL
    ); CREATE INDEX IF NOT EXISTS discord_communities_public ON discord_communities(is_public, name);`);
  }
  if (!db.prepare('PRAGMA table_info(staff_access)').all().some(column => column.name === 'moderate_content')) {
    db.exec('BEGIN');
    try { db.exec(fs.readFileSync(path.join(__dirname, 'migrations', '0016_content_moderation.sql'), 'utf8')); db.exec('COMMIT'); }
    catch (error) { db.exec('ROLLBACK'); throw error; }
  }
  if (!db.prepare('PRAGMA table_info(guilds)').all().some(column => column.name === 'featured')) {
    db.exec('BEGIN');
    try { db.exec(fs.readFileSync(path.join(__dirname, 'migrations', '0019_featured_listings.sql'), 'utf8')); db.exec('COMMIT'); }
    catch (error) { db.exec('ROLLBACK'); throw error; }
  }
  db.exec(fs.readFileSync(path.join(__dirname, 'migrations', '0020_achievement_catalog.sql'), 'utf8'));
  if (!db.prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='staff_access'").get().sql.includes("'senior_moderator'")) {
    db.exec('BEGIN');
    try { db.exec(fs.readFileSync(path.join(__dirname, 'migrations', '0021_staff_ranks.sql'), 'utf8')); db.exec('COMMIT'); }
    catch (error) { db.exec('ROLLBACK'); throw error; }
  }
  db.exec(fs.readFileSync(path.join(__dirname, 'migrations', '0022_bans.sql'), 'utf8'));
  db.exec(fs.readFileSync(path.join(__dirname, 'migrations', '0017_two_factor.sql'), 'utf8'));
  return db;
}

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  return salt + ':' + crypto.scryptSync(password, salt, 64).toString('hex');
}
function verifyPassword(password, stored) {
  const [salt, digest] = stored.split(':');
  if (!salt || !digest || !/^[a-f0-9]{128}$/.test(digest)) return false;
  return crypto.timingSafeEqual(crypto.scryptSync(password, salt, 64), Buffer.from(digest, 'hex'));
}
function digest(value) { return crypto.createHash('sha256').update(value).digest('hex'); }
function hexBytes(hex) {
  if (!/^(?:[a-f0-9]{2})+$/i.test(hex)) throw new Error('Invalid two-factor encryption data.');
  return Uint8Array.from(hex.match(/../g), part => parseInt(part, 16));
}
function bytesHex(bytes) { return Array.from(bytes, b => b.toString(16).padStart(2, '0')).join(''); }
async function twoFactorKey(value) {
  if (!/^[a-f0-9]{64}$/i.test(value || '')) throw new Error('Two-factor encryption key is not configured.');
  return crypto.subtle.importKey('raw', hexBytes(value), 'AES-GCM', false, ['encrypt', 'decrypt']);
}
async function encryptTwoFactor(secret, userId, keyValue) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encrypted = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: new TextEncoder().encode(userId) }, await twoFactorKey(keyValue), secret);
  return `${bytesHex(iv)}:${bytesHex(new Uint8Array(encrypted))}`;
}
async function decryptTwoFactor(value, userId, keyValue) {
  const [iv, encrypted, extra] = value.split(':');
  if (!iv || !encrypted || extra) throw new Error('Invalid two-factor encryption data.');
  const plaintext = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: hexBytes(iv), additionalData: new TextEncoder().encode(userId) }, await twoFactorKey(keyValue), hexBytes(encrypted));
  return new Uint8Array(plaintext);
}
function base32(bytes) {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  let buffer = 0, bits = 0, result = '';
  for (const byte of bytes) {
    buffer = (buffer << 8) | byte; bits += 8;
    while (bits >= 5) { bits -= 5; result += alphabet[(buffer >>> bits) & 31]; }
  }
  if (bits) result += alphabet[(buffer << (5 - bits)) & 31];
  return result;
}
async function twoFactorCounter(secret, code, now = Date.now()) {
  if (!/^\d{6}$/.test(code)) return null;
  const key = await crypto.subtle.importKey('raw', secret, { name: 'HMAC', hash: 'SHA-1' }, false, ['sign']);
  const current = Math.floor(now / 30000);
  for (const counter of [current, current - 1, current + 1]) {
    const data = new Uint8Array(8);
    new DataView(data.buffer).setBigUint64(0, BigInt(counter), false);
    const hash = new Uint8Array(await crypto.subtle.sign('HMAC', key, data));
    const offset = hash[hash.length - 1] & 15;
    const value = ((hash[offset] & 127) * 16777216 + hash[offset + 1] * 65536 + hash[offset + 2] * 256 + hash[offset + 3]) % 1000000;
    const expected = String(value).padStart(6, '0');
    let difference = 0;
    for (let i = 0; i < 6; i++) difference |= code.charCodeAt(i) ^ expected.charCodeAt(i);
    if (!difference) return counter;
  }
  return null;
}
function twoFactorPage(session, enabled) {
  return `${pageTitle('ACCOUNT SECURITY', 'Two-factor authentication.', enabled ? 'Authenticator protection is enabled.' : 'Add an authenticator app to your account.')}
    <div class="panel"><p>Use a time-based authenticator app. Save a recovery code first; losing both your authenticator and recovery code means you cannot sign in.</p>
    ${enabled
      ? `<form method="post" action="/account/two-factor/disable" class="form-grid">${csrf(session)}${field('password', 'Current password', '', { type: 'password', required: true, max: 128 })}${field('code', 'Authenticator code', '', { required: true, max: 6 })}<button class="button">Disable two-factor authentication</button></form>`
      : `<form method="post" action="/account/two-factor/setup" class="form-grid">${csrf(session)}${field('password', 'Current password', '', { type: 'password', required: true, max: 128 })}<button class="button">Set up authenticator</button></form>`}
    <p><a href="/account/recovery">Manage recovery code</a></p></div>`;
}
function esc(value) { return String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]); }
function field(name, label, value = '', opts = {}) {
  return `<label>${esc(label)}${opts.textarea
    ? `<textarea name="${name}" maxlength="${opts.max || 4000}" rows="4" ${opts.required ? 'required' : ''}>${esc(value)}</textarea>`
    : `<input name="${name}" value="${esc(value)}" maxlength="${opts.max || 120}" ${opts.required ? 'required' : ''} ${opts.type ? `type="${opts.type}"` : ''}>`}</label>`;
}
function select(name, label, options, value, blank = false) {
  return `<label>${esc(label)}<select name="${name}">${blank ? '<option value="">All</option>' : ''}${options.map(o => `<option value="${esc(o)}" ${o === value ? 'selected' : ''}>${esc(o)}</option>`).join('')}</select></label>`;
}
function csrf(session) { return `<input type="hidden" name="csrf" value="${esc(session.csrf)}">`; }
function inboxView(messages, blocks, session, page, hasMore, moderatorsAvailable) {
  const cards = messages.map(m => `<article class="panel"><h3>From ${esc(m.username)}${m.read_at ? '' : ' · Unread'}</h3><p class="muted">${esc(m.sent_at)} UTC</p><p>${esc(m.body).replaceAll('\n', '<br>')}</p><div class="actions">
    ${m.read_at ? '' : `<form method="post" action="/messages/${m.id}/read">${csrf(session)}<button class="button secondary">Mark read</button></form>`}
    <form method="post" action="/messages/${m.id}/delete">${csrf(session)}<button class="button secondary">Delete</button></form>
    <form method="post" action="/messages/${m.id}/block">${csrf(session)}<button class="button secondary">Block sender</button></form></div>
    <details><summary>Reply</summary><form method="post" action="/messages/send" class="form-grid">${csrf(session)}<input type="hidden" name="recipient" value="${esc(m.username)}">${field('body', 'Reply', '', { textarea: true, required: true, max: 2000 })}<button class="button">Send reply</button></form></details>
    <details><summary>Report message</summary><form method="post" action="/messages/${m.id}/report" class="form-grid">${csrf(session)}<p>Reporting shares this message and your reason with designated moderators. A report remains after you delete the message, but is deleted if either account is deleted. Review is not guaranteed or immediate.${moderatorsAvailable ? '' : ' No moderators are currently assigned; reports cannot be reviewed until one is appointed.'}</p>${field('reason', 'Reason for report', '', { textarea: true, required: true, max: 1000 })}<button class="button secondary">Submit report</button></form></details></article>`).join('');
  const blocked = blocks.map(b => `<form method="post" action="/messages/unblock">${csrf(session)}<input type="hidden" name="user_id" value="${b.id}"><span>${esc(b.username)}</span> <button class="button secondary">Unblock</button></form>`).join('');
  return `${pageTitle('PRIVATE MESSAGES', 'Your inbox.', 'Your inbox is private to your account. Reported messages are shared with moderators; messages are not end-to-end encrypted.')}<form method="post" action="/messages/send" class="panel form-grid">${csrf(session)}${field('recipient', 'Recipient website username', '', { required: true, max: 40 })}${field('body', 'Message', '', { textarea: true, required: true, max: 2000 })}<button class="button">Send message</button><p class="muted">Up to 20 send attempts per hour. There is no sent-message view. Mark messages read to clear the notification count.</p></form><h2>Received</h2>${cards || notice('No messages on this page.')}<div class="actions">${page > 0 ? `<a href="/messages?page=${page - 1}">Newer messages</a>` : ''}${hasMore ? `<a href="/messages?page=${page + 1}">Older messages</a>` : ''}</div><h2>Blocked users</h2><div class="panel">${blocked || '<p>None.</p>'}</div>`;
}
function moderationView(reports, contentReports, holds, session) {
  const cards = reports.map(r => `<article class="panel"><h2>Message from ${esc(r.sender)} to ${esc(r.reporter)}</h2><p class="muted">Reported ${esc(r.created)}</p><h3>Reported message</h3><p class="preserve">${esc(r.message_body)}</p><h3>Reason</h3><p class="preserve">${esc(r.reason)}</p><form method="post" action="/moderation/${r.id}" class="actions">${csrf(session)}<button class="button" name="status" value="Reviewed">Mark reviewed</button><button class="button secondary" name="status" value="Dismissed">Dismiss</button></form></article>`).join('');
  const content = contentReports.map(r => `<article class="panel"><h2>${esc(r.content_type)}: ${esc(r.title)}</h2><p>Submitted by ${esc(r.subject)} ? Reported by ${esc(r.reporter)}</p><p class="muted">Reported ${esc(r.created)}</p><h3>Snapshot</h3><p class="preserve">${esc(r.snapshot)}</p><h3>Reason</h3><p class="preserve">${esc(r.reason)}</p><form method="post" action="/moderation/content/${r.id}" class="actions">${csrf(session)}<button class="button" name="status" value="Reviewed">Mark reviewed</button><button class="button secondary" name="status" value="Dismissed">Dismiss</button></form>${session.can_moderate_content && r.content_type !== 'group' ? `<details><summary>Place listing hold</summary><form method="post" action="/moderation/holds/${r.id}" class="form-grid">${csrf(session)}${field('reason', 'Reason shown to listing owner', '', { textarea: true, required: true, max: 1000 })}${field('password', 'Your current password', '', { type: 'password', required: true, max: 128 })}<p>Unpublishes the listing until a moderator releases the hold. It does not suspend the account.</p><button class="button">Place hold</button></form></details>` : ''}</article>`).join('');
  const active = holds.map(h => `<article class="panel"><h3>${esc(h.content_type)}: ${esc(h.title || 'Deleted report')}</h3><p>Owner: ${esc(h.subject)} ? Held ${esc(h.created)}</p><p class="preserve">${esc(h.reason)}</p><form method="post" action="/moderation/holds/${h.id}/release" class="form-grid">${csrf(session)}${field('reason', 'Reason for release', '', { textarea: true, required: true, max: 1000 })}${field('password', 'Your current password', '', { type: 'password', required: true, max: 128 })}<p>Releasing does not republish the listing; its owner must choose to publish it.</p><button class="button">Release hold</button></form></article>`).join('');
  return `${pageTitle('MODERATION', 'Reports.', 'Reviewing a report does not automatically remove content or restrict accounts.')}<h2>Message reports</h2><div class="profile-list">${cards || notice('No pending message reports.')}</div><h2>Public content reports</h2><div class="profile-list">${content || notice('No pending content reports.')}</div>${session.can_moderate_content ? `<h2>Active listing holds</h2><div class="profile-list">${active || notice('No active listing holds available to you.')}</div>` : ''}`;
}
const moderationActor = `EXISTS (SELECT 1 FROM staff_access a JOIN users actor ON actor.id=a.user_id JOIN sessions x ON x.user_id=a.user_id
  WHERE a.user_id=? AND actor.password_hash=? AND x.csrf=? AND x.expires>?
  AND (a.rank='owner' OR (a.review_reports=1 AND a.moderate_content=1))
  AND (CASE a.rank WHEN 'owner' THEN 6 WHEN 'administrator' THEN 5 WHEN 'web_admin' THEN 4 WHEN 'senior_moderator' THEN 3 WHEN 'moderator' THEN 2 WHEN 'steward' THEN 1 ELSE 0 END) >
      COALESCE((SELECT CASE rank WHEN 'owner' THEN 6 WHEN 'administrator' THEN 5 WHEN 'web_admin' THEN 4 WHEN 'senior_moderator' THEN 3 WHEN 'moderator' THEN 2 WHEN 'steward' THEN 1 ELSE 0 END FROM staff_access WHERE user_id=subject_id),0))`;
const createHoldSql = `INSERT INTO moderation_holds (id, content_type, content_id, subject_id, report_id, actor_id, reason, created)
  SELECT ?, r.content_type, r.content_id, r.subject_id, r.id, ?, ?, ? FROM content_reports r
  WHERE r.id=? AND r.status='Pending' AND r.subject_id!=? AND r.reporter_id!=?
  AND ((r.content_type='character' AND EXISTS (SELECT 1 FROM characters WHERE id=r.content_id AND owner_id=r.subject_id AND is_public=1))
    OR (r.content_type='guild' AND EXISTS (SELECT 1 FROM guilds WHERE id=r.content_id AND owner_id=r.subject_id AND is_public=1))
    OR (r.content_type='discord' AND EXISTS (SELECT 1 FROM discord_communities WHERE id=r.content_id AND owner_id=r.subject_id AND is_public=1)))
  AND NOT EXISTS (SELECT 1 FROM moderation_holds h WHERE h.content_type=r.content_type AND h.content_id=r.content_id AND h.released IS NULL)
  AND ${moderationActor}`;
const releaseHoldSql = `UPDATE moderation_holds SET released_by=?, released=?, release_reason=?
  WHERE id=? AND released IS NULL AND subject_id!=?
  AND NOT EXISTS (SELECT 1 FROM content_reports r WHERE r.id=moderation_holds.report_id AND r.reporter_id=?) AND ${moderationActor}`;
function holdNotice(hold) {
  return hold ? `<div class="panel"><strong>Publication on hold</strong><p class="preserve">${esc(hold.reason)}</p><p>You can edit this listing privately. It cannot be published until staff release the hold.</p></div>` : '';
}
const reportTargets = {
  characters: { table: 'characters', type: 'character', title: 'name', snapshot: "account_name || ' · ' || race || ' · ' || class || ' · ' || alliance || ' · ' || title", publicFilter: 'is_public=1' },
  guilds: { table: 'guilds', type: 'guild', title: 'name', snapshot: 'description', publicFilter: 'is_public=1' },
  groups: { table: 'groups', type: 'group', title: 'title', snapshot: 'description', publicFilter: "starts_at > strftime('%Y-%m-%dT%H:%M:%fZ','now','-12 hours')" },
  communities: { table: 'discord_communities', type: 'discord', title: 'name', snapshot: "description || ' · Invite: ' || invite", publicFilter: 'is_public=1' }
};
const rankLabels = { owner: 'Owner', administrator: 'Full Admin', web_admin: 'Web Admin', senior_moderator: 'Senior Moderator', moderator: 'Moderator', steward: 'Steward', member: 'Member' };
const rankLevels = { member: 0, steward: 1, moderator: 2, senior_moderator: 3, web_admin: 4, administrator: 5, owner: 6 };
function canonicalIp(input) {
  if (!input || input !== input.trim()) return null;
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(input)) {
    const parts = input.split('.');
    return parts.every(part => String(Number(part)) === part && Number(part) <= 255) ? parts.join('.') : null;
  }
  if (!/^[\da-f:.]+$/i.test(input) || !input.includes(':')) return null;
  try {
    const hostname = new URL(`http://[${input}]/`).hostname.slice(1, -1);
    const mapped = hostname.match(/^::ffff:([\da-f]{1,4}):([\da-f]{1,4})$/);
    if (!mapped) return hostname;
    const a = parseInt(mapped[1], 16), b = parseInt(mapped[2], 16);
    return [a >> 8, a & 255, b >> 8, b & 255].join('.');
  } catch { return null; }
}
function adminView(users, session, query, selectedRanks, bannedOnly) {
  const cards = users.map(u => {
    const editable = u.id !== session.id && rankLevels[u.rank] < rankLevels[session.staff_rank];
    const options = Object.keys(rankLevels).filter(rank => rankLevels[rank] < rankLevels[session.staff_rank]);
    const form = editable ? `<form method="post" action="/admin/access" class="form-grid">${csrf(session)}<input type="hidden" name="user_id" value="${esc(u.id)}"><label>Rank<select name="rank">${options.map(rank => `<option value="${rank}" ${rank === u.rank ? 'selected' : ''}>${esc(rankLabels[rank])}</option>`).join('')}</select></label><label class="check"><input type="checkbox" name="manage_users" value="1" ${u.manage_users ? 'checked' : ''}> Manage users and staff access (administrators only)</label><label class="check"><input type="checkbox" name="review_reports" value="1" ${u.review_reports ? 'checked' : ''}> Review reports</label><label class="check"><input type="checkbox" name="moderate_content" value="1" ${u.moderate_content ? 'checked' : ''}> Place and release listing holds (requires report review)</label>${field('password', 'Your current password', '', { type: 'password', required: true, max: 128 })}<button class="button">Save permissions</button></form>` : '<p class="muted">Your own account and accounts of equal or higher rank cannot be edited here.</p>';
    const ban = editable ? `<form method="post" action="/admin/ban" class="form-grid">${csrf(session)}<input type="hidden" name="user_id" value="${esc(u.id)}"><input type="hidden" name="active" value="${u.banned ? '0' : '1'}">${field('reason', u.banned ? 'Reason for lifting ban' : 'Reason for ban', '', { required: true, max: 1000 })}${field('password', 'Your current password', '', { type: 'password', required: true, max: 128 })}<button class="button secondary">${u.banned ? 'Lift ban' : 'Ban account'}</button></form>` : '';
    return `<article class="panel"><h2>${esc(u.username)}</h2><p>Rank: ${esc(rankLabels[u.rank])} · ${u.banned ? 'Banned' : 'Active'}</p>${form}${ban}</article>`;
  }).join('');
  const filters = Object.entries(rankLabels).map(([rank, label]) => `<label class="check"><input type="checkbox" name="rank" value="${rank}" ${selectedRanks.includes(rank) ? 'checked' : ''}> ${esc(label)}</label>`).join('');
  return `${pageTitle('ADMINISTRATION', 'Manage users.', 'Ranks limit whom staff can manage. Only explicitly granted permissions are available.')}<p><a class="button secondary" href="/admin/featured">Manage featured listings</a>${session.staff_rank === 'owner' ? ' <a class="button secondary" href="/admin/ip-bans">Manage IP bans</a>' : ''}</p><form method="get" action="/admin" class="panel filters">${field('q', 'Search website username', query, { max: 40 })}<fieldset><legend>Filter by rank (none selected shows all)</legend>${filters}</fieldset><label class="check"><input type="checkbox" name="banned" value="1" ${bannedOnly ? 'checked' : ''}> Banned accounts only</label><button class="button">Search</button></form><p class="muted">Members have no staff permissions. Administrators may manage only lower ranks and cannot grant permissions they do not have. Owners are appointed outside the site.</p><div class="profile-list">${cards || notice('No users found.')}</div>`;
}
function ipBansView(entries, session, query) {
  const cards = entries.map(entry => `<article class="panel"><h3>${esc(entry.address)}</h3><p class="preserve">${esc(entry.reason)}</p><form method="post" action="/admin/ip-bans" class="form-grid">${csrf(session)}<input type="hidden" name="address" value="${esc(entry.address)}"><input type="hidden" name="active" value="0">${field('reason', 'Reason for lifting ban', '', { required: true, max: 1000 })}${field('password', 'Your current password', '', { type: 'password', required: true, max: 128 })}<button class="button secondary">Lift IP ban</button></form></article>`).join('');
  return `${pageTitle('ADMINISTRATION', 'IP bans.', 'Exact-address blocks, available only to owners.')}<p>IP addresses can be shared or change. Blocking one can affect unrelated users and can be bypassed; addresses, reasons and staff actions are retained in the ban audit. Your current address cannot be blocked here.</p><form method="post" action="/admin/ip-bans" class="panel form-grid">${csrf(session)}<input type="hidden" name="active" value="1">${field('address', 'Exact IPv4 or IPv6 address', '', { required: true, max: 45 })}${field('reason', 'Reason for ban', '', { required: true, max: 1000 })}${field('password', 'Your current password', '', { type: 'password', required: true, max: 128 })}<button class="button">Ban IP address</button></form><form method="get" class="panel filters">${field('q', 'Search IP address', query, { max: 45 })}<button class="button">Search</button></form><p class="muted">Showing up to 100 matches.</p><div class="profile-list">${cards || notice('No active IP bans.')}</div><p><a href="/admin">Return to administration</a></p>`;
}
const featuredTables = { guild: 'guilds', event: 'guild_events', discord: 'discord_communities' };
function featuredAdminView(listings, session, query) {
  const cards = listings.map(item => `<article class="panel"><h3>${esc(item.name)}</h3><p>${esc(item.type)} · ${item.is_public ? 'Public' : 'Private'} · ${item.featured ? 'Featured' : 'Not featured'}</p><form method="post" action="/admin/featured" class="form-grid">${csrf(session)}<input type="hidden" name="type" value="${esc(item.type)}"><input type="hidden" name="id" value="${esc(item.id)}"><input type="hidden" name="featured" value="${item.featured ? '0' : '1'}">${field('password', 'Your current password', '', { type: 'password', required: true, max: 128 })}<button class="button">${item.featured ? 'Remove featured status' : 'Make featured'}</button></form></article>`).join('');
  return `${pageTitle('ADMINISTRATION', 'Featured listings.', 'Manually promote guilds, events and Discord communities.')}<p>Featured listings appear first in their matching public directory and are labeled. Private listings remain private; past events remain hidden. No payments or subscriptions are collected.</p><form method="get" class="panel filters">${field('q', 'Search listing name', query, { max: 120 })}<button class="button">Search</button></form><p class="muted">Showing up to 100 matches per listing type.</p><div class="profile-list">${cards || notice('No listings found.')}</div><p><a href="/admin">Return to administration</a></p>`;
}
const staffUpdateSql = `INSERT INTO staff_access (user_id, rank, manage_users, review_reports, moderate_content, updated_by, updated_at)
  SELECT target.id, ?, ?, ?, ?, actor.user_id, ? FROM users target JOIN staff_access actor ON actor.user_id=?
  JOIN users acting ON acting.id=actor.user_id
  WHERE target.id=? AND target.id!=actor.user_id
    AND acting.password_hash=? AND EXISTS (SELECT 1 FROM sessions WHERE user_id=actor.user_id AND csrf=? AND expires>?)
    AND (actor.rank='owner' OR (actor.rank IN ('administrator','web_admin') AND actor.manage_users=1))
    AND (CASE ? WHEN 'administrator' THEN 5 WHEN 'web_admin' THEN 4 WHEN 'senior_moderator' THEN 3 WHEN 'moderator' THEN 2 WHEN 'steward' THEN 1 ELSE 0 END) < (CASE actor.rank WHEN 'owner' THEN 6 WHEN 'administrator' THEN 5 WHEN 'web_admin' THEN 4 ELSE 0 END)
    AND COALESCE((SELECT CASE rank WHEN 'owner' THEN 6 WHEN 'administrator' THEN 5 WHEN 'web_admin' THEN 4 WHEN 'senior_moderator' THEN 3 WHEN 'moderator' THEN 2 WHEN 'steward' THEN 1 ELSE 0 END FROM staff_access WHERE user_id=target.id), 0) < (CASE actor.rank WHEN 'owner' THEN 6 WHEN 'administrator' THEN 5 WHEN 'web_admin' THEN 4 ELSE 0 END)
    AND (?=0 OR actor.rank='owner' OR actor.review_reports=1) AND (?=0 OR actor.rank='owner' OR actor.moderate_content=1)
  ON CONFLICT(user_id) DO UPDATE SET rank=excluded.rank, manage_users=excluded.manage_users, review_reports=excluded.review_reports, moderate_content=excluded.moderate_content, updated_by=excluded.updated_by, updated_at=excluded.updated_at`;
const accountBanSql = `INSERT INTO user_bans (user_id,active,reason,updated_by,updated_at)
  SELECT target.id,?,?,a.user_id,? FROM users target JOIN staff_access a ON a.user_id=? JOIN users actor ON actor.id=a.user_id
  WHERE target.id=? AND target.id!=a.user_id AND actor.password_hash=?
  AND EXISTS (SELECT 1 FROM sessions WHERE user_id=a.user_id AND csrf=? AND expires>?)
  AND (a.rank='owner' OR (a.rank IN ('administrator','web_admin') AND a.manage_users=1))
  AND COALESCE((SELECT CASE rank WHEN 'owner' THEN 6 WHEN 'administrator' THEN 5 WHEN 'web_admin' THEN 4 WHEN 'senior_moderator' THEN 3 WHEN 'moderator' THEN 2 WHEN 'steward' THEN 1 ELSE 0 END FROM staff_access WHERE user_id=target.id),0)
    < (CASE a.rank WHEN 'owner' THEN 6 WHEN 'administrator' THEN 5 WHEN 'web_admin' THEN 4 ELSE 0 END)
  ON CONFLICT(user_id) DO UPDATE SET active=excluded.active,reason=excluded.reason,updated_by=excluded.updated_by,updated_at=excluded.updated_at`;
const ipBanSql = `INSERT INTO ip_bans (address,active,reason,updated_by,updated_at)
  SELECT ?,?,?,a.user_id,? FROM staff_access a JOIN users actor ON actor.id=a.user_id
  WHERE a.user_id=? AND a.rank='owner' AND actor.password_hash=?
  AND EXISTS (SELECT 1 FROM sessions WHERE user_id=a.user_id AND csrf=? AND expires>?)
  ON CONFLICT(address) DO UPDATE SET active=excluded.active,reason=excluded.reason,updated_by=excluded.updated_by,updated_at=excluded.updated_at`;
function layout(title, body, session) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(title)} · Tamriel Armory</title><link rel="stylesheet" href="/style.css"></head><body>
  <header class="topbar"><a class="brand" href="/">✦ <span>TAMRIEL <b>COMMUNITY</b></span></a><nav aria-label="Main navigation"><a href="/characters">Armory</a><a href="/guilds">Guilds</a><a href="/events">Events</a><a href="/groups">Groups</a><a href="/communities">Discord</a>${session ? `<a href="/messages">Messages <span aria-label="${session.unread} unread messages">(${session.unread})</span></a><a href="/applications">Applications</a><a href="/guild-bookmarks">Saved guilds</a><a href="/recruitment">Recruitment</a>${session.can_manage_users ? '<a href="/admin">Admin</a>' : ''}<a href="/dashboard">My armory</a><a href="/guild-dashboard">Guild tools</a>` : '<a href="/login">Sign in</a><a class="nav-button" href="/register">Join</a>'}</nav></header>
  <main>${body}</main><footer><span>✦ TAMRIEL ARMORY</span><p>An independent community project. Not affiliated with or endorsed by ZeniMax Online Studios or Bethesda. All profiles are self-reported.</p><p><a href="/guidelines">Community guidelines</a> | <a href="/privacy">Privacy notice</a> · <a href="/art-credits">Art credits</a>${session ? ' · <a href="/report">Report content</a> · <a href="/account">Account settings</a> · <a href="/account/delete">Delete account</a>' : ''}${session?.is_moderator ? ' · <a href="/moderation">Moderation</a>' : ''}${session?.can_manage_users ? ' · <a href="/admin">Administration</a>' : ''}</p></footer></body></html>`;
}
function notice(text) { return `<p class="notice">${esc(text)}</p>`; }
function pageTitle(kicker, title, description) { return `<div class="page-heading"><span class="eyebrow">${esc(kicker)}</span><h1>${esc(title)}</h1><p>${esc(description)}</p></div>`; }
function privacyNotice() {
  return `<article class="guidelines panel">${pageTitle('YOUR COMMUNITY', 'Beta privacy notice', 'How this beta handles information you choose to share.')}
    <h3>Information you provide</h3><p>We store account credentials as password hashes and store the profile, guild, Discord community, event, group, application, message, bookmark and report information you submit. Do not use your ESO password or share sensitive personal information.</p>
    <h3>Visibility</h3><p>Published profiles and listings are public; their content can be copied by others. Private character and guild profiles are available to their owners. Applications and messages are stored on the server, not end-to-end encrypted. Authorized reviewers can see reported messages or content snapshots and the report reason. Your saved guilds are private. Authorized staff can place listing holds; the owner sees the hold reason. Hold and release records are retained until the listing owner's account is deleted.</p>
    <h3>Hosting and security</h3><p>The beta is hosted by Cloudflare, which processes requests and may collect technical information under its own policies. The site uses a seven-day session cookie for sign-in and stores security and abuse-prevention records. Administrators may ban accounts; owners can block exact IP addresses. Ban records and audit history include reasons and, for IP bans, the address; they remain until an operator removes them. Authenticator secrets are encrypted using a deployment-held key. External links lead to independently operated services.</p>
    <h3>Deletion and recovery</h3><p>Signed-in users can delete their account using the footer link. This deletes associated site records, including messages sent and received and reports involving the account, from the active database. Cloudflare point-in-time recovery may retain earlier database states for a limited period, and public content may have been copied elsewhere. Restoring a backup can reintroduce deleted records and requires operator reconciliation.</p>
    <h3>Beta limitations</h3><p>Review and response to reports are not guaranteed. A support contact, formal retention schedule, and complete privacy and legal review have not yet been established. Avoid sharing information you would not want stored on the site.</p></article>`;
}
function renderGuidelines(markdown) {
  const lines = markdown.split(/\r?\n/);
  let html = '', list = false;
  const closeList = () => { if (list) { html += '</ul>'; list = false; } };
  for (const line of lines) {
    if (/^### /.test(line)) { closeList(); html += `<h3>${esc(line.slice(4))}</h3>`; continue; }
    if (/^## /.test(line)) { closeList(); html += `<h2>${esc(line.slice(3))}</h2>`; continue; }
    if (/^# /.test(line)) { closeList(); html += `<div class="guidelines-title">${esc(line.slice(2))}</div>`; continue; }
    if (/^---$/.test(line)) { closeList(); html += '<hr>'; continue; }
    if (/^- /.test(line)) {
      if (!list) { html += '<ul>'; list = true; }
      let item = esc(line.slice(2));
      item = item.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
      html += `<li>${item}</li>`; continue;
    }
    if (!line.trim()) { closeList(); continue; }
    closeList();
    let paragraph = esc(line);
    paragraph = paragraph.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
    html += `<p>${paragraph}</p>`;
  }
  closeList();
  return html;
}
function stamp(value) { return esc(value.replace('T', ' ').slice(0, 16)) + ' UTC'; }
function setCounts(items, bar) {
  const counts = new Map();
  for (const item of items) {
    if (!sharedSlots.includes(item.slot) && !item.slot.startsWith(bar + ' ')) continue;
    const name = item.set_name.trim();
    if (name) counts.set(name, (counts.get(name) || 0) + (item.two_handed ? 2 : 1));
  }
  return [...counts].sort((a, b) => a[0].localeCompare(b[0]));
}
function equipmentHtml(items, editable, action, session) {
  const bySlot = new Map(items.map(item => [item.slot, item]));
  const cards = slots.map(slot => {
    const i = bySlot.get(slot);
    return `<article class="gear-card"><span class="slot">${esc(slot)}</span>${i ? `<strong>${esc(i.name)}</strong><span>${esc([i.item_type, i.quality, i.trait].filter(Boolean).join(' · '))}</span>${i.set_name ? `<span class="gold">${esc(i.set_name)}</span>` : ''}${i.enchantment ? `<span>Enchantment: ${esc(i.enchantment)}</span>` : ''}${i.details ? `<p>${esc(i.details)}</p>` : ''}${i.two_handed ? '<span>Two-handed</span>' : ''}${editable ? `<form method="post" action="${action}/equipment/delete">${csrf(session)}<input type="hidden" name="slot" value="${esc(slot)}"><button class="text-button">Remove</button></form>` : ''}` : '<span class="muted">Not entered</span>'}</article>`;
  }).join('');
  const counts = ['Front', 'Back'].map(bar => `<div><h3>${bar} bar</h3>${setCounts(items, bar).map(([name, count]) => `<p>${esc(name)} <b>${count}</b></p>`).join('') || '<p class="muted">No sets entered</p>'}</div>`).join('');
  const editor = editable ? `<details class="panel"><summary>Add or replace equipment</summary><form method="post" action="${action}/equipment" class="form-grid">${csrf(session)}
    ${select('slot', 'Slot', slots, slots[0])}${field('name', 'Item name', '', { required: true })}${field('set_name', 'Set name')}${field('item_type', 'Item type')}${field('quality', 'Quality')}${field('trait', 'Trait')}${field('enchantment', 'Enchantment')}${field('details', 'Details', '', { textarea: true, max: 1000 })}
    <label class="check"><input type="checkbox" name="two_handed" value="1"> Two-handed weapon (main hand only)</label><button class="button" type="submit">Save item</button></form></details>` : '';
  return `<section><div class="section-title"><div><span class="eyebrow">THE LOADOUT</span><h2>Equipment</h2></div><p>Shared armor and jewelry, plus each weapon bar.</p></div><div class="gear-grid">${cards}</div><div class="set-counts">${counts}</div>${editor}</section>`;
}
function characterForm(c, session, action) {
  return `<form class="panel form-grid" method="post" action="${action}">${csrf(session)}
    ${field('name', 'Character name', c.name, { required: true })}${field('account_name', 'ESO account / display name', c.account_name, { required: true })}
    ${field('title', 'Character title', c.title)}${field('level', 'Level', c.level || 50, { type: 'number', max: 50 })}
    ${field('champion_points', 'Champion Points', c.champion_points || 0, { type: 'number', max: 1000 })}${field('mundus', 'Mundus Stone', c.mundus)}
    ${field('health', 'Health', c.health || 0, { type: 'number', max: 100000 })}${field('magicka', 'Magicka', c.magicka || 0, { type: 'number', max: 100000 })}${field('stamina', 'Stamina', c.stamina || 0, { type: 'number', max: 100000 })}
    ${field('portrait', 'Portrait URL or image reference', c.portrait)}
    ${select('platform', 'Platform', platforms, c.platform)}${select('region', 'Region', regions, c.region)}
    ${select('alliance', 'Alliance', alliances, c.alliance)}${select('class', 'Class', classes, c.class)}${select('race', 'Race', races, c.race)}
    <label class="check"><input type="checkbox" name="is_public" value="1" ${c.is_public ? 'checked' : ''}> Publish this profile and its builds</label>
    <p class="muted full">Private profiles and builds are visible only to you. Public information is self-reported and may be found in search.</p><button class="button">Save character</button></form>`;
}
function buildForm(b, session, action) {
  return `<form class="panel form-grid" method="post" action="${action}">${csrf(session)}
    ${field('name', 'Build name', b.name, { required: true })}${field('skills', 'Skills and bars', b.skills, { textarea: true })}
    ${field('champion_points', 'Champion Points', b.champion_points, { textarea: true })}${field('consumables', 'Consumables', b.consumables, { textarea: true })}
    ${select('category', 'Build category', buildCategories, b.category)}${field('mundus', 'Mundus Stone', b.mundus)}
    ${field('food', 'Food', b.food)}${field('potions', 'Potions', b.potions)}
    ${field('attributes', 'Attributes', b.attributes, { textarea: true })}${field('rotation', 'Rotation', b.rotation, { textarea: true })}
    ${field('strategy', 'Combat strategy', b.strategy, { textarea: true })}${field('notes', 'Notes', b.notes, { textarea: true })}
    <button class="button">Save build</button></form>`;
}
const trialProgressGroups = [
  ['Trials', [
    ['hel-ra', 'Hel Ra Citadel', [null, null, 'Celestial Warrior', null, null]],
    ['aetherian-archive', 'Aetherian Archive', [null, null, 'Celestial Mage', null, null]],
    ['sanctum-ophidia', 'Sanctum Ophidia', [null, null, 'Celestial Serpent', null, null]],
    ['maw-of-lorkhaj', 'Maw of Lorkhaj', [null, null, 'Rakkhat', null, null]],
    ['halls-of-fabrication', 'Halls of Fabrication', [null, null, 'Assembly General', 'Trifecta', null]],
    ['asylum-sanctorium', 'Asylum Sanctorium', ['Llothis', 'Felms', '+2', 'Trifecta', null]],
    ['cloudrest', 'Cloudrest', ['+1', '+2', '+3', 'Trifecta', null]],
    ['sunspire', 'Sunspire', ['Yolnahkriin', 'Lokkestiiz', 'Nahviintaas', 'Trifecta', null]],
    ['kynes-aegis', "Kyne's Aegis", ['Yandir', 'Vrol', 'Falgravn', 'Trifecta', null]],
    ['rockgrove', 'Rockgrove', ['Oaxiltso', 'Bahsei', 'Xalvakka', 'Trifecta', null]],
    ['lucent-citadel', 'Lucent Citadel', ['Count', 'Orphic', 'Arcane Knot', 'Trifecta', null]],
    ['ossein-cage', 'Ossein Cage', ['Shapers', 'Jynorah', 'Kazpian', 'Trifecta', null]]
  ], [0, 1, 2, 3, 4]],
  ['Arenas', [
    ['blackrose-prison', 'Blackrose Prison', [null, null, null, 'Unchained', 'No-death']],
    ['maelstrom-arena', 'Maelstrom Arena', [null, null, null, null, 'No-death']],
    ['vateshran-hollows', 'Vateshran Hollows', [null, null, null, 'Spirit Slayer', 'No-death']]
  ], [0, 4, 5]],
  ['Dungeons', [
    ['fang-lair', 'Fang Lair', [null, null, null, 'Leave No Bone Unbroken']],
    ['scalecaller-peak', 'Scalecaller Peak', [null, null, null, 'Mountain God']],
    ['moon-hunter-keep', 'Moon Hunter Keep', [null, null, null, 'Pure Lunacy']],
    ['march-of-sacrifices', 'March of Sacrifices', [null, null, null, 'Apex Predator']],
    ['frostvault', 'Frostvault', [null, null, null, 'Relentless Raider']],
    ['depths-of-malatar', 'Depths of Malatar', [null, null, null, 'Depths Defier']],
    ['lair-of-maarselok', 'Lair of Maarselok', [null, null, null, "Nature's Wrath"]],
    ['moongrave-fane', 'Moongrave Fane', [null, null, null, 'Defanged the Devourer']],
    ['icereach', 'Icereach', [null, null, null, 'Storm Foe']],
    ['unhallowed-grave', 'Unhallowed Grave', [null, null, null, "Bonecaller's Bane"]],
    ['stone-garden', 'Stone Garden', [null, null, null, 'True Genius']],
    ['castle-thorn', 'Castle Thorn', [null, null, null, 'Bane of Thorns']],
    ['black-drake-villa', 'Black Drake Villa', [null, null, null, 'Ardent Bibliophile']],
    ['the-cauldron', 'The Cauldron', [null, null, null, 'Subterranean Smasher']],
    ['red-petal-bastion', 'Red Petal Bastion', [null, null, null, 'of the Silver Rose']],
    ['dread-cellar', 'Dread Cellar', [null, null, null, 'the Dreaded']],
    ['coral-aerie', 'Coral Aerie', [null, null, null, 'Coral Caretaker']],
    ['shipwrights-regret', "Shipwright's Regret", [null, null, null, 'Privateer']],
    ['earthen-root-enclave', 'Earthen Root Enclave', [null, null, null, "Invaders' Bane"]],
    ['graven-deep', 'Graven Deep', [null, null, null, 'Fist of Tava']],
    ['bal-sunnar', 'Bal Sunnar', [null, null, null, 'Temporal Tempest']],
    ['scriveners-hall', "Scrivener's Hall", [null, null, null, "Curator's Champion"]],
    ['oathsworn-pit', 'Oathsworn Pit', [null, null, null, 'Oathsworn']],
    ['bedlam-veil', 'Bedlam Veil', [null, null, null, "Bedlam's Disciple"]],
    ['exiled-redoubt', 'Exiled Redoubt', [null, null, null, 'Revenge Breaker']],
    ['lep-seclusa', 'Lep Seclusa', [null, null, null, 'Sic Semper']],
    ['naj-caldeesh', 'Naj-Caldeesh', [null, null, null, 'Key to the Stone']],
    ['black-gem-foundry', 'Black Gem Foundry', [null, null, null, 'Cut Above the Rest']]
  ], [4]]
];
const trialProgressColumns = ['Veteran', 'Partial HM 1', 'Partial HM 2', 'Hard mode', 'Trifecta', 'No-death'];
function progressGroups(custom) {
  return trialProgressGroups.map(([group, rows, columns]) => [group, [...rows, ...custom.filter(item => item.category === group).map(item => [item.id, item.name, JSON.parse(item.details)])], columns]);
}
function progressKeys(groups) {
  return new Set(groups.flatMap(([, rows, columns]) => rows.flatMap(([id, , details]) =>
    columns.filter(index => ['Veteran', ...details][index]).map(index => `${id}:${index}`))));
}
function achievementCatalogForm(group, characterId, session) {
  const details = group === 'Trials'
    ? `${field('partial_1', 'Partial hard mode 1 title (optional)', '', { max: 120 })}${field('partial_2', 'Partial hard mode 2 title (optional)', '', { max: 120 })}${field('hard_mode', 'Hard mode title (leave blank to omit)', 'Hard mode', { max: 120 })}${field('trifecta', 'Trifecta title (leave blank to omit)', 'Trifecta', { max: 120 })}`
    : group === 'Arenas' ? `${field('trifecta', 'Trifecta achievement title (optional)', '', { max: 120 })}<p>Veteran and no-death checkboxes are included.</p>`
      : field('trifecta', 'Dungeon trifecta achievement title', '', { required: true, max: 120 });
  return `${pageTitle('ADMINISTRATION', `Add ${group} entry.`, 'This adds a row to every character’s achievement table.')}<form method="post" action="/admin/achievement-catalog" class="panel form-grid">${csrf(session)}<input type="hidden" name="group" value="${esc(group)}"><input type="hidden" name="character" value="${esc(characterId)}">${field('name', 'Activity name', '', { required: true, max: 120 })}${details}${field('password', 'Your current password', '', { type: 'password', required: true, max: 128 })}<button class="button">Add entry</button></form><p><a href="${characterId ? `/characters/${esc(characterId)}#achievements` : '/admin'}">Cancel</a></p>`;
}
function trialProgressHtml(characterId, progress, editable, session, custom) {
  const completed = new Set(progress ? JSON.parse(progress.completed) : []);
  const tables = progressGroups(custom).map(([group, rows, columns]) => `<div class="progress-table-wrap"><table class="progress-table${group === 'Dungeons' ? ' progress-table-dungeons' : group === 'Arenas' ? ' progress-table-arenas' : ''}">
    <caption>${group}</caption><thead><tr><th scope="col">${group === 'Dungeons' ? 'Dungeon' : 'Activity'}</th>${columns.map(index => `<th scope="col">${group === 'Dungeons' ? 'Dungeon trifectas' : trialProgressColumns[index]}</th>`).join('')}</tr></thead>
    <tbody>${rows.map(([id, name, details]) => `<tr><th scope="row">${esc(name)}</th>${columns.map(index => {
      const label = ['Veteran', ...details][index];
      if (!label) return '<td class="progress-na"><span aria-label="Not applicable">—</span></td>';
      const key = `${id}:${index}`, marked = completed.has(key);
      const description = `${name}: ${trialProgressColumns[index]}${index > 0 && label !== trialProgressColumns[index] ? ` (${label})` : ''}`;
      const value = editable
        ? `<input type="checkbox" name="completed" value="${esc(key)}" aria-label="${esc(description)}"${marked ? ' checked' : ''}>`
        : marked ? '<span class="progress-mark" aria-label="Marked completed">X</span>' : '<span class="visually-hidden">Not marked completed</span>';
      return `<td>${value}${index > 0 && label !== trialProgressColumns[index] ? `<span class="progress-label">${esc(label)}</span>` : ''}</td>`;
    }).join('')}</tr>`).join('')}</tbody></table></div>${session?.can_manage_users ? `<a class="button secondary" href="/admin/achievement-catalog?group=${group}&amp;character=${esc(characterId)}">Add ${group} entry</a>` : ''}`).join('');
  const content = `${tables}${editable ? '<button class="button">Save achievement progress</button>' : ''}`;
  return `<div class="trial-progress"><h3>Trials, arenas &amp; dungeons</h3><p class="muted">Self-reported and unverified. Unmarked does not necessarily mean incomplete; achievements may be account-wide. Progress follows this character's privacy setting.</p>${editable ? `<form method="post" action="/characters/${characterId}/achievements/progress">${csrf(session)}<input type="hidden" name="progress_form" value="1">${content}</form>` : content}</div>`;
}
function achievementsHtml(characterId, achievements, progress, editable, session, custom) {
  const base = `/characters/${characterId}/achievements`;
  const form = (achievement, action) => `<form method="post" action="${action}" class="form-grid">${csrf(session)}
    ${field('name', 'Achievement name', achievement.name, { required: true })}
    ${select('scope', 'Reported scope', ['Unknown', 'Account-wide', 'Character-specific'], achievement.scope || 'Unknown')}
    ${field('notes', 'Notes', achievement.notes, { textarea: true, max: 1000 })}
    <button class="button">Save achievement</button></form>`;
  const cards = achievements.map(a => `<article class="panel"><h3>${esc(a.name)}</h3><p>${esc(a.scope)} · Updated ${stamp(a.updated)}</p>${a.notes ? `<p class="preserve">${esc(a.notes)}</p>` : ''}${editable ? `<details><summary>Edit achievement</summary>${form(a, `${base}/${a.id}/edit`)}</details><form method="post" action="${base}/${a.id}/delete">${csrf(session)}<button class="text-button">Remove achievement</button></form>` : ''}</article>`).join('');
  return `<section id="achievements"><div class="section-title"><div><span class="eyebrow">YOUR JOURNEY</span><h2>Achievements</h2></div></div>${trialProgressHtml(characterId, progress, editable, session, custom)}<p class="muted">Manually entered and unverified. Scope is reported by the player; entries follow this character's privacy setting and are not proof of completion.</p><div class="details-grid">${cards || notice('No achievements added yet.')}</div>${editable ? `<details class="panel"><summary>Add achievement</summary>${form({}, base)}</details>` : ''}</section>`;
}
function guildBookmarkForm(guildId, saved, session) {
  return `<form method="post" action="/guild-bookmarks/${guildId}/${saved ? 'remove' : 'add'}">${csrf(session)}<button class="button secondary">${saved ? 'Remove bookmark' : 'Bookmark guild'}</button></form>`;
}
function discordInvite(value) {
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' || url.username || url.password || url.port || url.search || url.hash) return '';
    if (!((url.hostname === 'discord.gg' && /^\/[a-zA-Z0-9_-]+\/?$/.test(url.pathname)) ||
      (url.hostname === 'discord.com' && /^\/invite\/[a-zA-Z0-9_-]+\/?$/.test(url.pathname)))) return '';
    return url.href;
  } catch { return ''; }
}
function communityForm(entry, session, action) {
  return `<form class="panel form-grid" method="post" action="${action}">${csrf(session)}
    ${field('name', 'Community name', entry.name, { required: true })}
    ${field('description', 'Description', entry.description, { textarea: true, max: 2000 })}
    ${field('invite', 'Discord invite URL', entry.invite, { required: true, max: 2048 })}
    ${select('platform', 'Platform', ['Any', ...guildPlatforms], entry.platform || 'Any')}
    ${select('region', 'Region', ['Any', 'North America', 'Europe'], entry.region || 'Any')}
    <label class="check"><input type="checkbox" name="is_public" value="1" ${entry.is_public ? 'checked' : ''}> Publish in the directory</label>
    <p class="muted full">Only list communities you have permission to represent. Invites and descriptions are public when published and are not verified. Discord is independently operated.</p>
    <button class="button">Save community</button></form>`;
}
function communityCards(entries, showPrivacy) {
  return entries.map(c => `<a class="profile-card" href="/communities/${c.id}"><span class="avatar">✦</span><div>${c.featured ? '<span class="eyebrow">Featured</span>' : ''}<h3>${esc(c.name)}</h3><p>${esc(c.platform)} · ${esc(c.region)}${showPrivacy ? ` · ${c.is_public ? 'Public' : 'Private'}` : ''}</p></div><b>↗</b></a>`).join('');
}
function communityPage(c, owner, session) {
  const invite = discordInvite(c.invite);
  return `<a class="back" href="/communities">← Discord directory</a>${pageTitle('COMMUNITY DIRECTORY', c.name, `${c.platform} · ${c.region}`)}<div class="panel"><p class="preserve">${esc(c.description)}</p><p class="muted">Community-submitted and unverified. Discord and its communities are independently operated.</p>${invite ? `<p><a class="button" href="${esc(invite)}" target="_blank" rel="nofollow noopener noreferrer">Open Discord invite ↗</a></p>` : notice('Invite unavailable.')}${owner ? `<div class="actions"><a class="button secondary" href="/communities/${c.id}/edit">Edit listing</a><form method="post" action="/communities/${c.id}/delete">${csrf(session)}<label class="check"><input type="checkbox" name="confirm" value="1" required> Permanently delete listing</label><button class="button secondary">Delete listing</button></form></div>` : ''}</div>`;
}
function guildBookmarksPage(bookmarks, session) {
  const cards = bookmarks.map(g => `<article class="panel"><h3>${g.is_public ? `<a href="/guilds/${g.id}">${esc(g.name)}</a>` : 'Unavailable guild'}</h3>${g.is_public ? `<p>${esc(g.platform)} · ${esc(g.region)}</p>` : '<p>This listing is no longer public.</p>'}${guildBookmarkForm(g.id, true, session)}</article>`).join('');
  return `${pageTitle('TAMRIEL GUILDS', 'Saved guilds.', 'Your bookmarks are private.')}<p class="muted">You can save up to 100 guilds. Unpublished listings appear without their details until public again; you can remove them here.</p><div class="details-grid">${cards || notice('No saved guilds yet.')}</div>`;
}
function guildHouse(g) {
  if (!g.house_name && !g.house_visit) return '';
  return `<section><h3>Guild house</h3>${g.house_name ? `<p>${esc(g.house_name)}</p>` : ''}${g.house_visit ? `<p class="preserve">${esc(g.house_visit)}</p>` : ''}<p class="muted">Visit details are provided by the guild owner and are not verified.</p></section>`;
}
function guildForm(g, session, action) {
  const selected = new Set(g.focuses || []);
  return `<form class="panel form-grid" method="post" action="${action}">${csrf(session)}
    ${field('name', 'Guild name', g.name, { required: true })}
    ${select('platform', 'Platform', guildPlatforms, g.platform)}
    ${select('region', 'Region', serverRegions, g.region)}
    ${select('alliance', 'Alliance', alliances, g.alliance)}
    ${field('member_count', 'Member count', g.member_count || 0, { type: 'number', max: 100000 })}
    ${select('activity', 'Activity level', ['Low', 'Moderate', 'Active', 'Very Active'], g.activity)}
    ${select('recruitment', 'Recruitment status', ['Open', 'Limited', 'Closed'], g.recruitment)}
    ${select('language', 'Language', languages, g.language)}
    ${field('min_cp', 'Minimum Champion Points', g.min_cp || 0, { type: 'number', max: 3600 })}
    ${field('discord', 'Discord invitation', g.discord)}${field('website', 'Website', g.website)}
    ${field('accent', 'Profile accent color', g.accent || '#d8b77c')}
    ${field('description', 'Guild description', g.description, { textarea: true, max: 6000 })}
    ${field('house_name', 'Guild house name (optional)', g.house_name, { max: 120 })}
    ${field('house_visit', 'How to visit the guild house (optional)', g.house_visit, { textarea: true, max: 2000 })}
    <p class="muted full">Visit information is public when this guild profile is published. Only share details you have permission to publish.</p>
    <fieldset class="focus-picker full"><legend>Guild focus</legend><div>${guildFocuses.map(f => `<label class="check"><input type="checkbox" name="focus" value="${esc(f)}" ${selected.has(f) ? 'checked' : ''}> ${esc(f)}</label>`).join('')}</div></fieldset>
    <label class="check"><input type="checkbox" name="beginner_friendly" value="1" ${g.beginner_friendly ? 'checked' : ''}> Beginner friendly</label>
    <label class="check"><input type="checkbox" name="voice_required" value="1" ${g.voice_required ? 'checked' : ''}> Voice chat required</label>
    <label class="check"><input type="checkbox" name="is_public" value="1" ${g.is_public === 0 ? '' : 'checked'}> Publish guild profile</label>
    <p class="muted full">Guild details are community-submitted. No guild roster or recruitment claim is verified unless independently confirmed.</p>
    <button class="button">Save guild</button></form>`;
}
function requireText(data, name, max = 120) {
  const v = (data.get(name) || '').trim();
  if (!v || v.length > max) throw new Error(`Please provide ${name.replaceAll('_', ' ')} (up to ${max} characters).`);
  return v;
}
function optionalText(data, name, max = 120) {
  const v = (data.get(name) || '').trim();
  if (v.length > max) throw new Error(`${name.replaceAll('_', ' ')} is too long.`);
  return v;
}
function passwordInput(data) {
  const password = data.get('password') || '';
  if (!password || password.length > 128) throw new Error('Please provide password (up to 128 characters).');
  return password;
}
function optionalInteger(data, name, max) {
  const raw = (data.get(name) || '').trim();
  if (!raw) return 0;
  if (!/^\d+$/.test(raw)) throw new Error(`${name.replaceAll('_', ' ')} must be a whole number.`);
  const value = Number(raw);
  if (value > max) throw new Error(`${name.replaceAll('_', ' ')} is too large.`);
  return value;
}
function optionalUrl(data, name) {
  const value = optionalText(data, name, 2048);
  if (!value) return '';
  let url;
  try { url = new URL(value); } catch { throw new Error(`${name} must be a complete URL.`); }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') throw new Error(`${name} must use HTTP or HTTPS.`);
  return url.href;
}
function choice(data, name, choices) {
  const v = requireText(data, name);
  if (!choices.includes(v)) throw new Error(`Invalid ${name}.`);
  return v;
}
function eventStart(data) {
  const value = requireText(data, 'starts_at', 16);
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) throw new Error('Invalid event date.');
  const date = new Date(`${value}:00.000Z`);
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 16) !== value || date.getTime() <= Date.now()) throw new Error('Invalid event date: enter a future UTC time.');
  return date.toISOString();
}
function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = []; let size = 0;
    req.on('data', chunk => {
      size += chunk.length;
      if (size > maxBody) { reject(new Error('Request too large.')); req.destroy(); return; }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(new URLSearchParams(Buffer.concat(chunks).toString('utf8'))));
    req.on('error', reject);
  });
}
function createApp(db, config = {}) {
  const attempts = new Map();
  const dummyHash = hashPassword(crypto.randomBytes(32).toString('hex'));
  const secure = config.secureCookies || false;
  const origin = config.publicOrigin || null;
  const mfaKey = config.twoFactorKey || process.env.TWO_FACTOR_KEY;
  if (origin && new URL(origin).origin !== origin) throw new Error('PUBLIC_ORIGIN must be an exact origin without a trailing slash.');
  function sessionFor(req) {
    const cookie = (req.headers.cookie || '').split(';').map(x => x.trim()).find(x => x.startsWith('armory_session='));
    if (!cookie) return null;
    const token = cookie.slice('armory_session='.length);
    if (!/^[a-f0-9]{64}$/.test(token)) return null;
    return db.prepare(`SELECT users.id, users.username, users.discord, sessions.csrf,
      (SELECT COUNT(*) FROM private_messages WHERE recipient_id = users.id AND read_at IS NULL) AS unread,
      COALESCE(staff.rank, 'member') AS staff_rank,
      COALESCE(staff.rank='owner' OR staff.review_reports=1, 0) AS is_moderator, COALESCE(staff.rank='owner' OR (staff.review_reports=1 AND staff.moderate_content=1), 0) AS can_moderate_content,
      COALESCE(staff.rank='owner' OR (staff.rank IN ('administrator','web_admin') AND staff.manage_users=1), 0) AS can_manage_users
      FROM sessions JOIN users ON users.id = sessions.user_id LEFT JOIN staff_access staff ON staff.user_id=users.id
      WHERE sessions.token_hash = ? AND sessions.expires > ?
      AND NOT EXISTS (SELECT 1 FROM user_bans b WHERE b.user_id=users.id AND b.active=1)`).get(digest(token), Date.now());
  }
  function redirect(res, target, cookie) {
    res.writeHead(303, { Location: target, ...(cookie ? { 'Set-Cookie': cookie } : {}) }); res.end();
  }
  function send(res, status, content, session) {
    res.writeHead(status, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'same-origin', 'Content-Security-Policy': "default-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'" });
    res.end(layout(status === 200 ? 'Tamriel Armory' : 'Notice', content, session));
  }
  function cookie(token, age) { return `armory_session=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${age}${secure ? '; Secure' : ''}`; }
  function newSession(userId) {
    const token = crypto.randomBytes(32).toString('hex');
    db.prepare('DELETE FROM sessions WHERE expires <= ?').run(Date.now());
    db.prepare('INSERT INTO sessions VALUES (?, ?, ?, ?)').run(digest(token), userId, crypto.randomBytes(32).toString('hex'), Date.now() + sessionAge * 1000);
    return cookie(token, sessionAge);
  }
  function twoFactorAttempt(userId) {
    const window = Math.floor(Date.now() / 900000);
    const attempt = db.prepare(`INSERT INTO two_factor_attempts (user_id, window, attempts) VALUES (?, ?, 1)
      ON CONFLICT(user_id) DO UPDATE SET window=excluded.window, attempts=CASE WHEN window=excluded.window THEN attempts+1 ELSE 1 END
      WHERE window!=excluded.window OR attempts<6`).run(userId, window);
    return !!attempt.changes;
  }
  async function consumeTwoFactor(user, code, session) {
    if (!twoFactorAttempt(user.id)) return null;
    const factor = db.prepare('SELECT * FROM user_two_factor WHERE user_id=? AND enabled=1').get(user.id);
    if (!factor) return null;
    const counter = await twoFactorCounter(await decryptTwoFactor(factor.secret, user.id, mfaKey), code);
    if (counter === null) return null;
    const result = db.prepare(`UPDATE user_two_factor SET last_counter=? WHERE user_id=? AND enabled=1 AND secret=? AND last_counter<?
      AND EXISTS (SELECT 1 FROM users WHERE id=? AND password_hash=?)
      AND (? IS NULL OR EXISTS (SELECT 1 FROM sessions WHERE user_id=? AND csrf=? AND expires>?))`)
      .run(counter, user.id, factor.secret, counter, user.id, user.password_hash, session?.csrf || null, user.id, session?.csrf || null, Date.now());
    if (!result.changes) return null;
    db.prepare('DELETE FROM two_factor_attempts WHERE user_id=?').run(user.id);
    return { counter, secret: factor.secret };
  }
  function character(id, session) {
    const c = db.prepare('SELECT characters.*, users.discord FROM characters JOIN users ON users.id = characters.owner_id WHERE characters.id = ?').get(id);
    return c && (c.is_public || (session && c.owner_id === session.id)) ? c : null;
  }
  function owner(c, session) { return c && session && c.owner_id === session.id; }
  function equipment(c, buildId) {
    return buildId ? db.prepare('SELECT * FROM equipment WHERE character_id = ? AND build_id = ?').all(c.id, buildId) : db.prepare('SELECT * FROM equipment WHERE character_id = ? AND build_id IS NULL').all(c.id);
  }
  function guild(id, session) {
    const g = db.prepare('SELECT * FROM guilds WHERE id = ?').get(id);
    if (!g || (!g.is_public && !(session && g.owner_id === session.id))) return null;
    g.focuses = db.prepare('SELECT focus FROM guild_focuses WHERE guild_id = ? ORDER BY focus').all(id).map(row => row.focus);
    return g;
  }
  return async function handler(req, res) {
    let session = null;
    try {
      const url = new URL(req.url, 'http://localhost');
      const p = url.pathname;
      const ip = canonicalIp(req.socket.remoteAddress || '');
      if (p !== '/health' && ip && db.prepare('SELECT 1 FROM ip_bans WHERE address=? AND active=1').get(ip)) return send(res, 403, notice('Access from this address is blocked.'), null);
      session = sessionFor(req);
      if (p === '/groups' || p.startsWith('/groups/') || (p === '/messages/compose' && url.searchParams.has('group'))) cleanupGroups(db);
      if (req.method === 'GET' && p === '/style.css') {
        res.writeHead(200, { 'Content-Type': 'text/css; charset=utf-8', 'X-Content-Type-Options': 'nosniff' }); return res.end(fs.readFileSync(path.join(__dirname, 'style.css')));
      }
      if (req.method === 'GET' && p === '/health') {
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
        db.prepare('SELECT 1').get();
        return res.end(JSON.stringify({ status: 'ok', database: 'ready' }));
      }
      if (req.method === 'GET' && p === '/assets/original/realm.svg') {
        res.writeHead(200, { 'Content-Type': 'image/svg+xml', 'Cache-Control': 'public, max-age=86400', 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'; sandbox" });
        return res.end(fs.readFileSync(path.join(__dirname, 'public', 'original', 'realm.svg')));
      }
      if (req.method === 'GET' && p.startsWith('/assets/eso/')) {
        return send(res, 404, notice('Asset not found.'), session);
      }
      if (req.method === 'GET' && p === '/') return send(res, 200, `<section class="hero dual-hero"><div class="hero-inner"><span class="eyebrow">THE COMMUNITY OF TAMRIEL</span><h1>Find your people.<br><em>Forge your legend.</em></h1><p>Discover guilds, inspect characters and share the builds that carry you through the realms of ESO.</p><div class="actions"><a class="button" href="/guilds">Find a guild <span>→</span></a><a class="button secondary" href="/characters">Explore the armory</a></div><div class="hero-note">✦ &nbsp; Guild discovery &nbsp; · &nbsp; Character builds &nbsp; · &nbsp; Player communities</div></div><div class="crest" aria-hidden="true"><div>✧</div><span>TAMRIEL<br>COMMUNITY</span></div></section><section class="discovery-duo"><article class="discovery-card armory-card"><span class="eyebrow">TAMRIEL ARMORY</span><h2>Every legend has a loadout.</h2><p>Search public characters, inspect equipment and build details, and share your own documented setup.</p><a class="button" href="/characters">Explore characters <span>→</span></a></article><article class="discovery-card guild-card"><span class="eyebrow">TAMRIEL GUILDS</span><h2>Find the people worth playing with.</h2><p>Explore guilds by platform, region, alliance, focus and recruitment status.</p><a class="button" href="/guilds">Find a guild <span>→</span></a></article></section><section class="intro"><span class="eyebrow">BUILT FOR THE ESO COMMUNITY</span><h2>Choose your path.</h2><div class="feature-grid"><article><span>01 / ARMORY</span><h3>Show your character</h3><p>Public profiles, gear and bar-aware build details.</p></article><article><span>02 / GUILDS</span><h3>Discover your community</h3><p>Find guilds with the focus and playstyle that fit you.</p></article><article><span>03 / TOGETHER</span><h3>Build your story</h3><p>Community discovery for the adventures ahead.</p></article></div></section>`, session);
      if (req.method === 'GET' && p === '/guidelines') {
        const markdown = fs.readFileSync(path.join(__dirname, 'COMMUNITY_GUIDELINES.md'), 'utf8');
        return send(res, 200, `<article class="guidelines panel">${renderGuidelines(markdown)}</article>`, session);
      }
      if (req.method === 'GET' && p === '/privacy') return send(res, 200, privacyNotice(), session);
      if (req.method === 'GET' && p === '/art-credits') {
        return send(res, 200, `<article class="guidelines panel">${pageTitle('CREATOR RESOURCES', 'Art and visual credits', 'An independent community project.')}<p>This site uses original styling rather than third-party artwork. ESO, ZeniMax Online Studios, Bethesda, and their trademarks are third-party property. Tamriel Community is not affiliated with or endorsed by them.</p><p>ESO creator resources are available from the <a href="https://www.elderscrollsonline.com/en-us/community" rel="noopener noreferrer">official community page</a>. Their inclusion in a resource package does not establish permission for every use.</p></article>`, session);
      }
      if (req.method === 'GET' && p === '/characters') {
        const values = ['q', 'platform', 'region', 'alliance', 'class', 'race'].map(k => (url.searchParams.get(k) || '').trim().slice(0, 120));
        const [q, platform, region, alliance, klass, race] = values;
        const like = '%' + q.replace(/[\\%_]/g, '\\$&') + '%';
        const allRanks = session && ['owner', 'administrator', 'web_admin'].includes(session.staff_rank) ? 1 : 0;
        const results = db.prepare(`SELECT * FROM characters WHERE is_public = 1 AND (?=1 OR (NOT EXISTS (SELECT 1 FROM staff_access s WHERE s.user_id=characters.owner_id AND s.rank!='member') AND NOT EXISTS (SELECT 1 FROM user_bans b WHERE b.user_id=characters.owner_id AND b.active=1))) AND (name LIKE ? ESCAPE '\\' OR account_name LIKE ? ESCAPE '\\') AND (? = '' OR platform = ?) AND (? = '' OR region = ?) AND (? = '' OR alliance = ?) AND (? = '' OR class = ?) AND (? = '' OR race = ?) ORDER BY name COLLATE NOCASE LIMIT 100`).all(allRanks, like, like, platform, platform, region, region, alliance, alliance, klass, klass, race, race);
        const cards = results.map(c => `<a class="profile-card" href="/characters/${c.id}"><span class="avatar">${esc(c.name[0].toUpperCase())}</span><div><h3>${esc(c.name)}</h3><p>${esc(c.account_name)} · ${esc(c.platform)} / ${esc(c.region)}</p><span>${esc(c.race)} · ${esc(c.class)} · ${esc(c.alliance)}</span></div><b>↗</b></a>`).join('');
        return send(res, 200, `${pageTitle('THE COMMUNITY', 'Find your fellow adventurers.', 'Explore public, player-entered profiles from across Tamriel.')}<form class="filters panel" method="get">${field('q', 'Character or account name', q)}${select('platform', 'Platform', platforms, platform, true)}${select('region', 'Region', regions, region, true)}${select('alliance', 'Alliance', alliances, alliance, true)}${select('class', 'Class', classes, klass, true)}${select('race', 'Race', races, race, true)}<button class="button">Search</button></form><div class="section-title"><h2>Characters</h2><p>Showing up to 100 public profiles</p></div><div class="profile-list">${cards || notice('No public characters found. Try another search or create your own.')}</div>`, session);
      }
      if (req.method === 'GET' && p === '/compare') {
        if (!session) return send(res, 401, notice('Sign in to compare with your character.'), session);
        const targetId = url.searchParams.get('character') || '';
        const target = db.prepare('SELECT * FROM characters WHERE id=? AND is_public=1 AND owner_id!=?').get(targetId, session.id);
        if (!target) return send(res, 404, notice('Character not found.'), session);
        const ownId = url.searchParams.get('own') || '';
        const available = db.prepare('SELECT id, name, account_name FROM characters WHERE owner_id=? ORDER BY name').all(session.id);
        const options = available.map(c => `<option value="${esc(c.id)}" ${c.id === ownId ? 'selected' : ''}>${esc(c.name)} · ${esc(c.account_name)}</option>`).join('');
        const form = available.length ? `<form method="get" class="panel form-grid"><input type="hidden" name="character" value="${esc(target.id)}"><label>Your character<select name="own" required><option value="">Select</option>${options}</select></label><button class="button">Compare</button></form>` : `<p class="notice">You have no characters yet. <a href="/characters/new">Add a character</a> to compare.</p>`;
        let comparison = '';
        if (ownId) {
          const own = db.prepare('SELECT * FROM characters WHERE id=? AND owner_id=?').get(ownId, session.id);
          if (!own) return send(res, 404, notice('Character not found.'), session);
          const characters = [];
          for (const c of [own, target]) {
            characters.push({ character: c, gear: equipment(c, null) });
          }
          comparison = `<div class="details-grid">${characters.map(({ character: c, gear }) => `<article class="panel"><h2><a href="/characters/${esc(c.id)}">${esc(c.name)}</a></h2><p>${esc(c.account_name)} · ${esc(c.platform)} · ${esc(c.region)}</p><p>${esc(c.race)} · ${esc(c.class)} · ${esc(c.alliance)}</p><p>Level ${c.level} · ${c.champion_points} CP · Mundus: ${esc(c.mundus || 'Not entered')}</p><p>Health: ${c.health || 'Not entered or zero'} · Magicka: ${c.magicka || 'Not entered or zero'} · Stamina: ${c.stamina || 'Not entered or zero'}</p>${['Front', 'Back'].map(bar => `<h3>${bar} bar sets</h3>${setCounts(gear, bar).map(([name, count]) => `<p>${esc(name)}: ${count}</p>`).join('') || '<p>Not entered</p>'}`).join('')}<p class="muted">Profile updated ${stamp(c.updated)}</p></article>`).join('')}</div>`;
        }
        return send(res, 200, `${pageTitle('TAMRIEL ARMORY', `Compare with ${target.name}.`, 'Choose your character to compare self-reported snapshots, not verified or calculated game stats.')}<p class="muted">Equipment shown is current character gear, not a build. No set effects or buffs are calculated.</p>${form}${comparison}`, session);
      }
      if (req.method === 'GET' && p === '/guilds') {
        const q = (url.searchParams.get('q') || '').trim().slice(0, 120);
        const platform = (url.searchParams.get('platform') || '').trim();
        const region = (url.searchParams.get('region') || '').trim();
        const alliance = (url.searchParams.get('alliance') || '').trim();
        const focus = (url.searchParams.get('focus') || '').trim();
        const recruitment = (url.searchParams.get('recruitment') || '').trim();
        const beginner = url.searchParams.get('beginner') === '1';
        const like = '%' + q.replace(/[\\%_]/g, '\\$&') + '%';
        const results = db.prepare(`SELECT DISTINCT guilds.* FROM guilds
          LEFT JOIN guild_focuses ON guild_focuses.guild_id = guilds.id
          WHERE guilds.is_public = 1
          AND guilds.name LIKE ? ESCAPE '\\'
          AND (? = '' OR guilds.platform = ?) AND (? = '' OR guilds.region = ?) AND (? = '' OR guilds.alliance = ?)
          AND (? = '' OR guild_focuses.focus = ?) AND (? = '' OR guilds.recruitment = ?)
          AND (? = 0 OR guilds.beginner_friendly = 1)
          ORDER BY guilds.featured DESC, guilds.member_count DESC, guilds.name COLLATE NOCASE LIMIT 100`)
          .all(like, platform, platform, region, region, alliance, alliance, focus, focus, recruitment, recruitment, beginner ? 1 : 0);
        const cards = results.map(g => `<a class="guild-card" href="/guilds/${g.id}" style="--guild-accent:${esc(g.accent)}"><div class="guild-emblem">${esc(g.name[0].toUpperCase())}</div><div>${g.featured ? '<span class="eyebrow">Featured</span>' : ''}<h3>${esc(g.name)}</h3><p>${esc(g.platform)} · ${esc(g.region)} · ${esc(g.alliance)}</p><span>${esc(g.member_count)} members · ${esc(g.recruitment)} recruitment · ${esc(g.activity)} activity</span></div><b>↗</b></a>`).join('');
        return send(res, 200, `${pageTitle('TAMRIEL GUILDS', 'Find your community.', 'Search guild profiles submitted by their owners and recruiters.')}<form class="filters panel" method="get">${field('q', 'Guild name', q)}${select('platform', 'Platform', guildPlatforms, platform, true)}${select('region', 'Region', serverRegions, region, true)}${select('alliance', 'Alliance', alliances, alliance, true)}${select('focus', 'Guild focus', guildFocuses, focus, true)}${select('recruitment', 'Recruitment', ['Open', 'Limited', 'Closed'], recruitment, true)}<label class="check"><input type="checkbox" name="beginner" value="1" ${beginner ? 'checked' : ''}> Beginner friendly</label><button class="button">Search guilds</button></form><div class="section-title"><h2>Guilds</h2><p>Showing up to 100 community-submitted listings</p></div><div class="guild-list">${cards || notice('No public guilds match this search. Create the first listing if you lead or recruit for a guild.')}</div><div class="actions">${session ? '<a class="button" href="/guilds/new">Add a guild</a>' : '<a class="button" href="/register">Create an account to add a guild</a>'}</div>`, session);
      }
      if (req.method === 'GET' && p === '/guilds/new' && session) return send(res, 200, `${pageTitle('TAMRIEL GUILDS', 'Add your guild.', 'Create a public, community-submitted guild profile.')}${guildForm({}, session, '/guilds/new')}`, session);
      if (req.method === 'GET' && p === '/applications' && session) {
        const applications = db.prepare(`SELECT a.*, g.name AS guild_name FROM guild_applications a
          JOIN guilds g ON g.id = a.guild_id WHERE a.applicant_id = ? ORDER BY a.updated DESC`).all(session.id);
        const guilds = db.prepare(`SELECT id, name FROM guilds WHERE is_public = 1 AND recruitment != 'Closed'
          AND owner_id != ? ORDER BY name`).all(session.id);
        const cards = applications.map(a => `<article class="panel"><h3>${esc(a.guild_name)}</h3><p>Status: ${esc(a.status)} · Updated ${stamp(a.updated)}</p><p class="preserve">${esc(a.message)}</p>${a.status === 'Pending' ? `<form method="post" action="/applications/${a.id}/withdraw">${csrf(session)}<button class="button secondary">Withdraw</button></form>` : ''}</article>`).join('');
        const form = guilds.length ? `<form class="panel form-grid" method="post" action="/applications">${csrf(session)}<label>Guild<select name="guild_id">${guilds.map(g => `<option value="${esc(g.id)}">${esc(g.name)}</option>`).join('')}</select></label>${field('message', 'Application message', '', { textarea: true, required: true, max: 2000 })}<p class="muted full">Shared privately with the guild listing owner. Avoid sensitive personal information. Submitted applications cannot be edited; withdraw and apply again if needed.</p><button class="button">Submit application</button></form>` : notice('No public guilds are currently accepting applications.');
        return send(res, 200, `${pageTitle('TAMRIEL GUILDS', 'My applications.', 'Apply to a public guild and check your application status.')}<div class="details-grid">${cards || notice('No applications yet.')}</div><h2>Apply to a guild</h2>${form}`, session);
      }
      if (req.method === 'GET' && p === '/account/delete' && session) {
        return send(res, 200, `${pageTitle('ACCOUNT', 'Delete your account?', 'This cannot be undone.')}<div class="panel"><p>This permanently deletes your account, sessions, characters, builds, equipment, achievements, crafting and collection showcases, guild bookmarks, guild listings, Discord communities, groups, events, registrations and applications. Applications and registrations submitted to your guilds, groups and events will also be deleted. Messages you sent or received will be deleted, including from other users' inboxes; reports involving your account will also be deleted.</p><form method="post" action="/account/delete" class="form-grid">${csrf(session)}${field('confirmation', 'Type DELETE to confirm', '', { required: true })}<div class="actions"><button class="button">Permanently delete account</button><a class="button secondary" href="/dashboard">Cancel</a></div></form></div>`, session);
      }
      if (req.method === 'GET' && p === '/account' && session) return send(res, 200, `${pageTitle('ACCOUNT', 'Account settings.', 'Choose what you share on your character profiles.')}<form class="panel form-grid" method="post" action="/account">${csrf(session)}${field('discord', 'Public Discord name (optional)', session.discord)}<p class="muted full">Displayed on all your public character profiles. Leave blank to hide it. Private profiles remain private.</p><button class="button">Save settings</button></form><p><a href="/account/recovery">Manage recovery code</a> · <a href="/account/two-factor">Two-factor authentication</a></p>`, session);
      if (req.method === 'GET' && p === '/account/two-factor') {
        if (!session) return send(res, 401, notice('Please sign in first.'), session);
        const enabled = db.prepare('SELECT enabled FROM user_two_factor WHERE user_id=?').get(session.id)?.enabled;
        return send(res, 200, twoFactorPage(session, enabled), session);
      }
      if (req.method === 'GET' && p === '/recruitment' && session) {
        const applications = db.prepare(`SELECT a.*, g.name AS guild_name, u.username FROM guild_applications a
          JOIN guilds g ON g.id = a.guild_id JOIN users u ON u.id = a.applicant_id
          WHERE g.owner_id = ? ORDER BY a.updated DESC`).all(session.id);
        const cards = applications.map(a => `<article class="panel"><h3>${esc(a.guild_name)} · ${esc(a.username)}</h3><p>Status: ${esc(a.status)} · Updated ${stamp(a.updated)}</p><p class="preserve">${esc(a.message)}</p>${a.status === 'Pending' ? `<form method="post" action="/applications/${a.id}/decision" class="actions">${csrf(session)}<button class="button" name="decision" value="Accepted">Accept</button><button class="button secondary" name="decision" value="Declined">Decline</button></form>` : ''}</article>`).join('');
        return send(res, 200, `${pageTitle('GUILD MANAGEMENT', 'Recruitment.', 'Only the listing owner can review applications. Decisions do not add players in ESO.')}<div class="details-grid">${cards || notice('No applications for your guilds.')}</div>`, session);
      }
      if (req.method === 'GET' && p === '/events') {
        const events = db.prepare(`SELECT e.*, g.name AS guild_name FROM guild_events e JOIN guilds g ON g.id=e.guild_id
          WHERE (g.is_public=1 OR g.owner_id=?) AND e.starts_at>? ORDER BY e.featured DESC, e.starts_at LIMIT 100`).all(session?.id || '', new Date().toISOString());
        const cards = events.map(e => `<a class="profile-card" href="/events/${e.id}"><div>${e.featured ? '<span class="eyebrow">Featured</span>' : ''}<h3>${esc(e.name)}</h3><p>${esc(e.guild_name)} · ${stamp(e.starts_at)} · ${e.capacity} places</p></div><b>↗</b></a>`).join('');
        return send(res, 200, `${pageTitle('TAMRIEL GUILDS', 'Upcoming events.', 'Community-hosted events and waitlists. Times are UTC.')}<div class="actions">${session ? '<a class="button" href="/events/new">Create event</a><a class="button secondary" href="/events/mine">My registrations</a>' : '<a class="button" href="/login">Sign in to register</a>'}</div><div class="profile-list">${cards || notice('No upcoming events.')}</div>`, session);
      }
      if (req.method === 'GET' && p === '/groups') {
        const platform = url.searchParams.get('platform') || '', region = url.searchParams.get('region') || '';
        const groups = db.prepare(`SELECT * FROM groups WHERE is_open=1 AND starts_at>?
          AND (?='' OR platform=?) AND (?='' OR region=?) ORDER BY starts_at LIMIT 100`).all(new Date().toISOString(), platform, platform, region, region);
        const cards = groups.map(g => `<a class="profile-card" href="/groups/${g.id}"><div><h3>${esc(g.title)}</h3><p>${esc(g.platform)} · ${esc(g.region)} · ${stamp(g.starts_at)} · ${g.capacity} places</p></div><b>↗</b></a>`).join('');
        return send(res, 200, `${pageTitle('TAMRIEL COMMUNITY', 'Find a group.', 'Discover player-created groups. Times are UTC.')}${groupExpiryNotice}<form method="get" class="filters panel">${select('platform', 'Platform', guildPlatforms, platform, true)}${select('region', 'Region', serverRegions, region, true)}<button class="button">Search</button></form><div class="actions">${session ? '<a class="button" href="/groups/new">Create group</a><a class="button secondary" href="/groups/mine">My groups</a>' : '<a class="button" href="/login">Sign in to join</a>'}</div><div class="profile-list">${cards || notice('No upcoming groups match this search.')}</div>`, session);
      }
      if (req.method === 'GET' && p === '/groups/new' && session) {
        return send(res, 200, `${pageTitle('GROUP FINDER', 'Create a group.', 'Listings are public and player-submitted. Times are UTC.')}${groupExpiryNotice}<form class="panel form-grid" method="post" action="/groups/new">${csrf(session)}${field('title', 'Group title', '', { required: true })}${field('description', 'Description', '', { textarea: true, max: 2000 })}${select('platform', 'Platform', guildPlatforms)}${select('region', 'Region', serverRegions)}${field('starts_at', 'Start time (UTC)', '', { type: 'datetime-local', required: true })}${field('capacity', 'Capacity (1–100)', '4', { type: 'number', required: true })}<p class="muted full">Only the owner can see the full roster; players can see their own registration. Overflow registrations are waitlisted in order. No notifications are sent.</p><button class="button">Create group</button></form>`, session);
      }
      if (req.method === 'GET' && p === '/groups/mine' && session) {
        const owned = db.prepare('SELECT * FROM groups WHERE owner_id=? AND starts_at>? ORDER BY starts_at DESC').all(session.id, groupCutoff());
        const registrations = db.prepare(`SELECT g.*, r.role, (SELECT COUNT(*) FROM group_registrations earlier
          WHERE earlier.group_id=r.group_id AND earlier.sequence<=r.sequence) AS position
          FROM group_registrations r JOIN groups g ON g.id=r.group_id WHERE r.user_id=? AND g.starts_at>? ORDER BY g.starts_at`).all(session.id, groupCutoff());
        const ownedCards = owned.map(g => `<a class="profile-card" href="/groups/${g.id}"><div><h3>${esc(g.title)}</h3><p>${stamp(g.starts_at)} · ${g.is_open ? 'Open' : 'Closed'}</p></div><b>↗</b></a>`).join('');
        const cards = registrations.map(g => `<article class="panel"><h3><a href="/groups/${g.id}">${esc(g.title)}</a></h3><p>${stamp(g.starts_at)} · ${esc(g.role)} · ${g.position <= g.capacity ? 'Registered' : `Waitlisted · position ${g.position - g.capacity}`}</p><form method="post" action="/groups/${g.id}/cancel">${csrf(session)}<button class="button secondary">Cancel registration</button></form></article>`).join('');
        return send(res, 200, `${pageTitle('GROUP FINDER', 'My groups.', 'Manage your listings and registrations.')}${groupExpiryNotice}<h2>Your listings</h2><div class="profile-list">${ownedCards || notice('No group listings.')}</div><h2>Your registrations</h2><div class="details-grid">${cards || notice('No group registrations.')}</div>`, session);
      }
      const groupMatch = p.match(/^\/groups\/([a-f0-9-]+)$/);
      if (req.method === 'GET' && groupMatch) {
        const g = db.prepare('SELECT groups.*, users.username FROM groups JOIN users ON users.id=groups.owner_id WHERE groups.id=? AND groups.starts_at>?').get(groupMatch[1], groupCutoff());
        if (!g) return send(res, 404, notice('Group not found.'), session);
        const registrations = db.prepare('SELECT r.*, u.username FROM group_registrations r JOIN users u ON u.id=r.user_id WHERE r.group_id=? ORDER BY r.sequence').all(g.id);
        const index = registrations.findIndex(r => r.user_id === session?.id), isOwner = session && session.id === g.owner_id;
        const roster = isOwner ? `<h2>Registrations</h2>${registrations.map((r, i) => `<p>${esc(r.username)} · ${esc(r.role)} · ${i < g.capacity ? 'Registered' : `Waitlist ${i + 1 - g.capacity}`}${r.user_id !== session.id ? ` · <a class="button secondary" href="/messages/compose?group=${g.id}&amp;candidate=${r.sequence}">Message ${esc(r.username)}</a>` : ''}</p>`).join('') || notice('No registrations yet.')}<form method="post" action="/groups/${g.id}/status">${csrf(session)}<button class="button secondary" name="open" value="${g.is_open ? '0' : '1'}">${g.is_open ? 'Close registration' : 'Reopen registration'}</button></form><form method="post" action="/groups/${g.id}/delete">${csrf(session)}<label class="check"><input type="checkbox" name="confirm" value="1" required> Permanently delete this group and its registrations</label><button class="button secondary">Delete group</button></form>` : '';
        const signup = session && g.is_open && g.starts_at > new Date().toISOString() ? `<form method="post" action="/groups/${g.id}/register" class="panel form-grid">${csrf(session)}${select('role', 'Role', eventRoles, index >= 0 ? registrations[index].role : 'Flexible')}<button class="button">${index >= 0 ? 'Update role' : 'Join group'}</button></form>` : '';
        return send(res, 200, `${pageTitle('GROUP FINDER', g.title, `${g.platform} · ${g.region} · ${stamp(g.starts_at)}`)}${groupExpiryNotice}<div class="panel"><p>Organized by ${esc(g.username)}</p><p class="preserve">${esc(g.description)}</p><p>${g.is_open ? 'Open' : 'Closed'} · Capacity: ${g.capacity} · Registrations: ${registrations.length}</p>${index >= 0 ? `<p>${index < g.capacity ? 'Registered' : `Waitlisted · position ${index + 1 - g.capacity}`}</p><a href="/groups/mine">Manage registration</a>` : ''}${session && !isOwner ? `<div class="actions"><a class="button secondary" href="/messages/compose?group=${g.id}">Message group leader</a></div>` : ''}</div>${signup}${roster}`, session);
      }
      if (req.method === 'GET' && p === '/events/new' && session) {
        const guilds = db.prepare('SELECT id, name FROM guilds WHERE owner_id=? ORDER BY name').all(session.id);
        const form = guilds.length ? `<form class="panel form-grid" method="post" action="/events/new">${csrf(session)}<label>Guild<select name="guild_id">${guilds.map(g => `<option value="${esc(g.id)}">${esc(g.name)}</option>`).join('')}</select></label>${field('name', 'Event name', '', { required: true })}${field('description', 'Description', '', { textarea: true, max: 2000 })}${field('starts_at', 'Start time (UTC)', '', { type: 'datetime-local', required: true })}${field('capacity', 'Capacity (1–100)', '12', { type: 'number', required: true })}<p class="muted full">Events appear publicly only while the guild listing is public. Players beyond capacity join a first-come waitlist.</p><button class="button">Create event</button></form>` : notice('Create a guild listing before adding an event.');
        return send(res, 200, `${pageTitle('GUILD MANAGEMENT', 'Create event.', 'Times are entered in UTC.')}${form}`, session);
      }
      if (req.method === 'GET' && p === '/events/mine' && session) {
        const registrations = db.prepare(`SELECT e.id, e.name, e.starts_at, e.capacity, g.name AS guild_name, r.role,
          (SELECT COUNT(*) FROM event_registrations earlier WHERE earlier.event_id=r.event_id AND earlier.sequence<=r.sequence) AS position
          FROM event_registrations r JOIN guild_events e ON e.id=r.event_id JOIN guilds g ON g.id=e.guild_id
          WHERE r.user_id=? ORDER BY e.starts_at`).all(session.id);
        const cards = registrations.map(r => `<article class="panel"><h3>${esc(r.name)}</h3><p>${esc(r.guild_name)} · ${stamp(r.starts_at)} · ${esc(r.role)}</p><p>${r.position <= r.capacity ? 'Registered' : `Waitlisted · position ${r.position - r.capacity}`}</p><form method="post" action="/events/${r.id}/cancel">${csrf(session)}<button class="button secondary">Cancel registration</button></form></article>`).join('');
        return send(res, 200, `${pageTitle('TAMRIEL GUILDS', 'My registrations.', 'Your status updates automatically when someone ahead of you cancels; no notifications are sent.')}<div class="details-grid">${cards || notice('No event registrations.')}</div>`, session);
      }
      const eventEditMatch = p.match(/^\/events\/([a-f0-9-]+)\/edit$/);
      if (req.method === 'GET' && eventEditMatch && session) {
        const event = db.prepare(`SELECT e.* FROM guild_events e JOIN guilds g ON g.id=e.guild_id WHERE e.id=? AND g.owner_id=?`).get(eventEditMatch[1], session.id);
        if (!event) return send(res, 404, notice('Event not found.'), session);
        return send(res, 200, `${pageTitle('GUILD MANAGEMENT', 'Edit event.', 'Times are UTC; participants are not notified of changes.')}<form class="panel form-grid" method="post" action="/events/${event.id}/edit">${csrf(session)}${field('name', 'Event name', event.name, { required: true })}${field('description', 'Description', event.description, { textarea: true, max: 2000 })}${field('starts_at', 'Start time (UTC)', event.starts_at.slice(0, 16), { type: 'datetime-local', required: true })}${field('capacity', 'Capacity (1–100)', event.capacity, { type: 'number', required: true })}<button class="button">Save event</button></form>`, session);
      }
      const eventMatch = p.match(/^\/events\/([a-f0-9-]+)$/);
      if (req.method === 'GET' && eventMatch) {
        const e = db.prepare(`SELECT e.*, g.name AS guild_name, g.owner_id, g.is_public FROM guild_events e JOIN guilds g ON g.id=e.guild_id WHERE e.id=?`).get(eventMatch[1]);
        if (!e || (!e.is_public && e.owner_id !== session?.id)) return send(res, 404, notice('Event not found.'), session);
        const registrations = db.prepare(`SELECT r.*, u.username FROM event_registrations r JOIN users u ON u.id=r.user_id WHERE r.event_id=? ORDER BY r.sequence`).all(e.id);
        const index = registrations.findIndex(r => r.user_id === session?.id);
        const owner = session && session.id === e.owner_id;
        const roster = owner ? `<h2>Registrations</h2>${registrations.map((r, i) => `<p>${esc(r.username)} · ${esc(r.role)} · ${i < e.capacity ? 'Registered' : `Waitlist ${i + 1 - e.capacity}`}</p>`).join('') || notice('No registrations yet.')}<a class="button secondary" href="/events/${e.id}/edit">Edit event</a><form method="post" action="/events/${e.id}/delete">${csrf(session)}<label class="check"><input type="checkbox" name="confirm" value="1" required> Permanently delete this event and its registrations</label><button class="button secondary">Delete event</button></form>` : '';
        const signup = session && e.is_public && e.starts_at > new Date().toISOString() ? `<form method="post" action="/events/${e.id}/register" class="panel form-grid">${csrf(session)}${select('role', 'Role', eventRoles, index >= 0 ? registrations[index].role : 'Flexible')}<button class="button">${index >= 0 ? 'Update role' : 'Register'}</button></form>` : '';
        return send(res, 200, `${pageTitle('GUILD EVENT', e.name, `${e.guild_name} · ${stamp(e.starts_at)}`)}<div class="panel"><p class="preserve">${esc(e.description)}</p><p>Capacity: ${e.capacity} · Registrations: ${registrations.length}</p>${index >= 0 ? `<p>${index < e.capacity ? 'Registered' : `Waitlisted · position ${index + 1 - e.capacity}`}</p><a href="/events/mine">Manage registration</a>` : ''}</div>${signup}${roster}`, session);
      }
      if (req.method === 'GET' && p === '/guild-dashboard' && session) {
        const guilds = db.prepare('SELECT * FROM guilds WHERE owner_id = ? ORDER BY name COLLATE NOCASE').all(session.id);
        const cards = guilds.map(g => `<a class="guild-card" href="/guilds/${g.id}" style="--guild-accent:${esc(g.accent)}"><div class="guild-emblem">${esc(g.name[0].toUpperCase())}</div><div><h3>${esc(g.name)}</h3><p>${esc(g.platform)} · ${esc(g.region)} · ${g.is_public ? 'Public' : 'Private'}</p></div><b>↗</b></a>`).join('');
        return send(res, 200, `${pageTitle('GUILD MANAGEMENT', `Welcome, ${session.username}.`, 'Manage guild profiles and public recruitment information.')}<div class="actions"><a class="button" href="/guilds/new">Add guild</a></div><div class="guild-list">${cards || notice('No guild profiles yet.')}</div>`, session);
      }
      if (req.method === 'GET' && p === '/communities') {
        const q = (url.searchParams.get('q') || '').trim().slice(0, 120);
        const platform = url.searchParams.get('platform') || '', region = url.searchParams.get('region') || '';
        const like = '%' + q.replace(/[\\%_]/g, '\\$&') + '%';
        const entries = db.prepare(`SELECT * FROM discord_communities WHERE is_public=1 AND name LIKE ? ESCAPE '\\'
          AND (?='' OR platform=? OR platform='Any') AND (?='' OR region=? OR region='Any')
          ORDER BY featured DESC, name COLLATE NOCASE LIMIT 100`).all(like, platform, platform, region, region);
        return send(res, 200, `${pageTitle('COMMUNITY DIRECTORY', 'Find a Discord community.', 'Browse independently operated, unverified community submissions.')}<form class="filters panel" method="get">${field('q', 'Community name', q)}${select('platform', 'Platform', guildPlatforms, platform, true)}${select('region', 'Region', ['North America', 'Europe'], region, true)}<button class="button">Search</button></form><p class="muted">Showing up to 100 public listings. Use your judgment when joining external communities.</p><div class="profile-list">${communityCards(entries, false) || notice('No communities found.')}</div><div class="actions">${session ? '<a class="button" href="/communities/new">Add community</a><a class="button secondary" href="/communities/mine">My communities</a>' : '<a class="button" href="/register">Create an account to add a community</a>'}</div>`, session);
      }
      if (req.method === 'GET' && (p === '/communities/new' || p === '/communities/mine')) {
        if (!session) return send(res, 401, notice('Please sign in first.'), session);
        if (p === '/communities/new') return send(res, 200, `${pageTitle('COMMUNITY DIRECTORY', 'Add a community.', 'Listings start private.')}${communityForm({}, session, p)}`, session);
        const entries = db.prepare('SELECT * FROM discord_communities WHERE owner_id=? ORDER BY name COLLATE NOCASE').all(session.id);
        return send(res, 200, `${pageTitle('COMMUNITY DIRECTORY', 'My communities.', 'Manage your directory listings.')}<div class="profile-list">${communityCards(entries, true) || notice('No community listings yet.')}</div><p><a class="button" href="/communities/new">Add community</a></p>`, session);
      }
      const communityMatch = p.match(/^\/communities\/([a-f0-9-]+)(?:\/(edit))?$/);
      if (req.method === 'GET' && communityMatch) {
        const entry = db.prepare('SELECT * FROM discord_communities WHERE id=?').get(communityMatch[1]);
        const owns = session && entry?.owner_id === session.id;
        if (!entry || (!entry.is_public && !owns) || (communityMatch[2] && !owns)) return send(res, 404, notice('Community not found.'), session);
        if (communityMatch[2]) return send(res, 200, `${pageTitle('COMMUNITY DIRECTORY', 'Edit community.', entry.name)}${holdNotice(db.prepare("SELECT reason FROM moderation_holds WHERE content_type='discord' AND content_id=? AND subject_id=? AND released IS NULL").get(entry.id, session.id))}${communityForm(entry, session, p)}`, session);
        return send(res, 200, communityPage(entry, owns, session), session);
      }
      if (req.method === 'GET' && p === '/guild-bookmarks') {
        if (!session) return send(res, 401, notice('Sign in to view your bookmarks.'), session);
        const bookmarks = db.prepare(`SELECT g.id, g.is_public, CASE WHEN g.is_public=1 THEN g.name END AS name,
          CASE WHEN g.is_public=1 THEN g.platform END AS platform, CASE WHEN g.is_public=1 THEN g.region END AS region
          FROM guild_bookmarks b JOIN guilds g ON g.id=b.guild_id WHERE b.user_id=? ORDER BY b.created DESC, g.id`).all(session.id);
        return send(res, 200, guildBookmarksPage(bookmarks, session), session);
      }
      const guildMatch = p.match(/^\/guilds\/([a-f0-9-]+)(?:\/(.*))?$/);
      if (guildMatch) {
        const g = guild(guildMatch[1], session);
        if (!g) return send(res, 404, notice('Guild not found.'), session);
        const isOwner = session && g.owner_id === session.id, tail = guildMatch[2] || '';
        if (req.method === 'GET' && !tail) {
          const focusHtml = g.focuses.map(f => `<span class="tag">${esc(f)}</span>`).join('');
          const accent = /^#[0-9a-f]{6}$/i.test(g.accent) ? g.accent : '#d8b77c';
          const bookmark = session && g.is_public && g.owner_id !== session.id
            ? guildBookmarkForm(g.id, !!db.prepare('SELECT 1 FROM guild_bookmarks WHERE user_id=? AND guild_id=?').get(session.id, g.id), session) : '';
          return send(res, 200, `<a class="back" href="/guilds">← All guilds</a><section class="guild-profile" style="--guild-accent:${esc(accent)}"><div class="guild-banner"><div class="guild-emblem large">${esc(g.name[0].toUpperCase())}</div><div><span class="eyebrow">COMMUNITY-SUBMITTED GUILD</span><h1>${esc(g.name)}</h1><p>${esc(g.platform)} · ${esc(g.region)} · ${esc(g.alliance)}</p></div></div><div class="guild-stats"><article><span>Members</span><strong>${esc(g.member_count)}</strong></article><article><span>Recruitment</span><strong>${esc(g.recruitment)}</strong></article><article><span>Activity</span><strong>${esc(g.activity)}</strong></article><article><span>Minimum CP</span><strong>${esc(g.min_cp)}</strong></article></div><div class="guild-body"><article class="panel"><h2>About</h2><p class="preserve">${esc(g.description || 'No description provided.')}</p><div class="tag-list">${focusHtml}</div>${guildHouse(g)}</article><aside class="panel"><h3>Guild details</h3><p>Language: ${esc(g.language)}</p><p>Beginner friendly: ${g.beginner_friendly ? 'Yes' : 'No'}</p><p>Voice chat: ${g.voice_required ? 'Required' : 'Not required'}</p>${g.discord ? `<p><a href="${esc(g.discord)}" rel="nofollow noopener" target="_blank">Discord invitation ↗</a></p>` : ''}${g.website ? `<p><a href="${esc(g.website)}" rel="nofollow noopener" target="_blank">Guild website ↗</a></p>` : ''}<p class="muted">Updated ${stamp(g.updated)} · Community-submitted</p>${bookmark}</aside></div>${isOwner ? `<div class="actions"><a class="button secondary" href="/guilds/${g.id}/edit">Edit guild</a></div>` : `<div class="actions"><a class="button secondary" href="/messages/compose?guild=${g.id}">Message guild owner</a></div>`}</section>`, session);
        }
        if (req.method === 'GET' && tail === 'edit' && isOwner) return send(res, 200, `${pageTitle('GUILD MANAGEMENT', 'Edit guild.', g.name)}${holdNotice(db.prepare("SELECT reason FROM moderation_holds WHERE content_type='guild' AND content_id=? AND subject_id=? AND released IS NULL").get(g.id, session.id))}${guildForm(g, session, `/guilds/${g.id}/edit`)}`, session);
      }
      if (req.method === 'GET' && (p === '/login' || p === '/register')) {
        const register = p === '/register';
        return send(res, 200, `${pageTitle('YOUR ARMORY', register ? 'Begin your story.' : 'Welcome back.', register ? 'Create a local Tamriel Armory account.' : 'Sign in to manage your characters.')}<form method="post" class="panel auth-form" action="${p}">${field('username', 'Username', '', { required: true, max: 40 })}${field('password', 'Password', '', { type: 'password', required: true, max: 128 })}${register ? '<p class="muted">Use at least 12 characters. Do not use your ESO password. Set up a recovery code after registering.</p>' : field('code', 'Authenticator code (if enabled)', '', { max: 6 })}<button class="button">${register ? 'Create account' : 'Sign in'}</button><p>${register ? 'Already have an account? <a href="/login">Sign in</a>' : 'New here? <a href="/register">Create an account</a> · <a href="/recover">Recover account</a>'}</p></form>`, session);
      }
      if (req.method === 'GET' && p === '/recover') return send(res, 200, `${pageTitle('ACCOUNT RECOVERY', 'Recover your account.', 'Use a recovery code you saved earlier. There is no email recovery.')}<form method="post" action="/recover" class="panel auth-form">${field('username', 'Website username', '', { required: true, max: 40 })}${field('code', 'Recovery code', '', { type: 'password', required: true, max: 64 })}${field('password', 'New password', '', { type: 'password', required: true, max: 128 })}<p>Use at least 12 characters. A successful reset signs out all sessions and consumes the code.</p><button class="button">Reset password</button></form>`, session);
      if (req.method === 'GET' && p === '/account/recovery') {
        if (!session) return send(res, 401, notice('Please sign in first.'), session);
        const enabled = db.prepare('SELECT enabled FROM user_two_factor WHERE user_id=?').get(session.id)?.enabled;
        return send(res, 200, `${pageTitle('ACCOUNT RECOVERY', 'Create a recovery code.', 'Keep the code in a password manager or another safe place.')}<form method="post" action="/account/recovery" class="panel auth-form">${csrf(session)}${field('password', 'Current password', '', { type: 'password', required: true, max: 128 })}${enabled ? field('code', 'Authenticator code', '', { required: true, max: 6 }) : ''}<p>Creating a new code replaces any previous code. It is shown only once; anyone holding it can reset your password and disable two-factor authentication. Without a saved code, account recovery is unavailable.</p><button class="button">Create recovery code</button></form>`, session);
      }
      if (req.method === 'GET' && p === '/admin') {
        if (!session?.can_manage_users) return send(res, 404, notice('Page not found.'), session);
        const q = (url.searchParams.get('q') || '').trim().slice(0, 40);
        const selectedRanks = [...new Set(url.searchParams.getAll('rank'))];
        const bannedOnly = url.searchParams.get('banned') === '1';
        if (selectedRanks.some(rank => !Object.hasOwn(rankLabels, rank))) return send(res, 400, notice('Invalid rank filter.'), session);
        const rankFilter = selectedRanks.length ? `AND COALESCE(s.rank,'member') IN (${selectedRanks.map(() => '?').join(',')})` : '';
        const users = db.prepare(`SELECT u.id, u.username, COALESCE(s.rank,'member') AS rank, COALESCE(s.manage_users,0) AS manage_users,
          COALESCE(s.review_reports,0) AS review_reports, COALESCE(s.moderate_content,0) AS moderate_content,
          COALESCE(b.active,0) AS banned FROM users u LEFT JOIN staff_access s ON s.user_id=u.id LEFT JOIN user_bans b ON b.user_id=u.id
          WHERE u.username LIKE ? AND EXISTS (SELECT 1 FROM staff_access a JOIN sessions x ON x.user_id=a.user_id
            WHERE a.user_id=? AND x.csrf=? AND x.expires>? AND (a.rank='owner' OR (a.rank IN ('administrator','web_admin') AND a.manage_users=1)))
          AND (?=0 OR b.active=1) ${rankFilter} ORDER BY u.username LIMIT 100`).all(`%${q}%`, session.id, session.csrf, Date.now(), bannedOnly ? 1 : 0, ...selectedRanks);
        return send(res, 200, adminView(users, session, q, selectedRanks, bannedOnly), session);
      }
      if (req.method === 'GET' && p === '/admin/ip-bans') {
        if (session?.staff_rank !== 'owner') return send(res, 404, notice('Page not found.'), session);
        const q = (url.searchParams.get('q') || '').trim().slice(0, 45);
        const entries = db.prepare('SELECT address,reason FROM ip_bans WHERE active=1 AND address LIKE ? ORDER BY updated_at DESC LIMIT 100').all(`%${q}%`);
        return send(res, 200, ipBansView(entries, session, q), session);
      }
      if (req.method === 'GET' && p === '/admin/featured') {
        if (!session?.can_manage_users) return send(res, 404, notice('Page not found.'), session);
        const q = (url.searchParams.get('q') || '').trim().slice(0, 120);
        const like = '%' + q.replace(/[\\%_]/g, '\\$&') + '%';
        const guilds = db.prepare("SELECT id,name,featured,is_public,'guild' AS type FROM guilds WHERE name LIKE ? ESCAPE '\\' ORDER BY name LIMIT 100").all(like);
        const events = db.prepare("SELECT e.id,e.name,e.featured,g.is_public,'event' AS type FROM guild_events e JOIN guilds g ON g.id=e.guild_id WHERE e.name LIKE ? ESCAPE '\\' ORDER BY e.name LIMIT 100").all(like);
        const discords = db.prepare("SELECT id,name,featured,is_public,'discord' AS type FROM discord_communities WHERE name LIKE ? ESCAPE '\\' ORDER BY name LIMIT 100").all(like);
        return send(res, 200, featuredAdminView([...guilds, ...events, ...discords], session, q), session);
      }
      if (req.method === 'GET' && p === '/admin/achievement-catalog') {
        if (!session?.can_manage_users) return send(res, 404, notice('Page not found.'), session);
        const group = url.searchParams.get('group') || '';
        const characterId = url.searchParams.get('character') || '';
        if (!['Trials', 'Arenas', 'Dungeons'].includes(group) || (characterId && !/^[a-f0-9-]{36}$/.test(characterId))) return send(res, 400, notice('Invalid entry request.'), session);
        return send(res, 200, achievementCatalogForm(group, characterId, session), session);
      }
      if (req.method === 'GET' && p === '/moderation') {
        if (!session?.is_moderator) return send(res, 404, notice('Page not found.'), session);
        const reports = db.prepare(`SELECT r.*, sender.username AS sender, reporter.username AS reporter FROM message_reports r
          JOIN users sender ON sender.id=r.sender_id JOIN users reporter ON reporter.id=r.reporter_id
          WHERE r.status='Pending' AND r.sender_id!=? AND r.reporter_id!=?
          AND EXISTS (SELECT 1 FROM staff_access a JOIN sessions x ON x.user_id=a.user_id WHERE a.user_id=? AND x.csrf=? AND x.expires>? AND (a.rank='owner' OR a.review_reports=1))
          ORDER BY r.created, r.id LIMIT 100`).all(session.id, session.id, session.id, session.csrf, Date.now());
        const contentReports = db.prepare(`SELECT r.*, subject.username AS subject, reporter.username AS reporter FROM content_reports r
          JOIN users subject ON subject.id=r.subject_id JOIN users reporter ON reporter.id=r.reporter_id
          WHERE r.status='Pending' AND r.subject_id!=? AND r.reporter_id!=?
          AND EXISTS (SELECT 1 FROM staff_access a JOIN sessions x ON x.user_id=a.user_id WHERE a.user_id=? AND x.csrf=? AND x.expires>? AND (a.rank='owner' OR a.review_reports=1))
          ORDER BY r.created, r.id LIMIT 100`).all(session.id, session.id, session.id, session.csrf, Date.now());
        const holds = session.can_moderate_content ? db.prepare(`SELECT h.*, r.title, u.username AS subject FROM moderation_holds h
          JOIN users u ON u.id=h.subject_id LEFT JOIN content_reports r ON r.id=h.report_id
          WHERE h.released IS NULL AND h.subject_id!=? AND (r.reporter_id IS NULL OR r.reporter_id!=?)
          AND EXISTS (SELECT 1 FROM staff_access a JOIN sessions x ON x.user_id=a.user_id WHERE a.user_id=? AND x.csrf=? AND x.expires>?
            AND (a.rank='owner' OR (a.review_reports=1 AND a.moderate_content=1))
            AND (CASE a.rank WHEN 'owner' THEN 6 WHEN 'administrator' THEN 5 WHEN 'web_admin' THEN 4 WHEN 'senior_moderator' THEN 3 WHEN 'moderator' THEN 2 WHEN 'steward' THEN 1 ELSE 0 END) >
              COALESCE((SELECT CASE rank WHEN 'owner' THEN 6 WHEN 'administrator' THEN 5 WHEN 'web_admin' THEN 4 WHEN 'senior_moderator' THEN 3 WHEN 'moderator' THEN 2 WHEN 'steward' THEN 1 ELSE 0 END FROM staff_access WHERE user_id=h.subject_id),0))
          ORDER BY h.created LIMIT 100`).all(session.id, session.id, session.id, session.csrf, Date.now()) : [];
        return send(res, 200, moderationView(reports, contentReports, holds, session), session);
      }
      if (req.method === 'GET' && p === '/report') {
        if (!session) return send(res, 401, notice('Please sign in first.'), session);
        const reviewers = db.prepare("SELECT EXISTS(SELECT 1 FROM staff_access WHERE rank='owner' OR review_reports=1) AS available").get().available;
        let suggested = '';
        try {
          const previous = new URL(req.headers.referer || '');
          const expected = origin || `${req.headers['x-forwarded-proto'] === 'https' ? 'https' : 'http'}://${req.headers.host}`;
          if (previous.origin === expected && /^\/(characters|guilds|groups|communities)\/[a-f0-9-]+\/?$/.test(previous.pathname)) suggested = previous.href;
        } catch { /* No usable referring page. */ }
        return send(res, 200, `${pageTitle('COMMUNITY SAFETY', 'Report public content.', 'Paste a public character, guild, group, or Discord community page URL from this site.')}<form method="post" action="/report" class="panel form-grid">${csrf(session)}${field('target', 'Public page URL', suggested, { required: true, max: 2048 })}${field('reason', 'Reason for report', '', { textarea: true, required: true, max: 1000 })}<p>A snapshot of the profile summary or listing description, Discord invite where applicable, and your reason will be shared with reviewers. It does not include equipment, builds, showcases, or guild-house instructions; describe the concern in your reason. It remains if the listing is removed, but is deleted if either account is deleted. Review is not guaranteed or immediate.${reviewers ? '' : ' No reviewers are currently assigned.'}</p><button class="button">Submit report</button></form>`, session);
      }
      if (req.method === 'GET' && p === '/messages/compose') {
        if (!session) return send(res, 401, `${notice('Please sign in to send a message.')}<p><a href="/login">Sign in</a></p>`, session);
        const characterId = url.searchParams.get('character') || '', guildId = url.searchParams.get('guild') || '', groupId = url.searchParams.get('group') || '';
        if (groupId) {
          if (characterId || guildId) return send(res, 404, notice('Group recipient not found.'), session);
          const candidate = url.searchParams.get('candidate');
          if (candidate !== null && !/^[1-9]\d{0,14}$/.test(candidate)) return send(res, 404, notice('Group recipient not found.'), session);
          const target = candidate === null
            ? db.prepare('SELECT g.title, u.username FROM groups g JOIN users u ON u.id=g.owner_id WHERE g.id=? AND g.owner_id!=? AND g.starts_at>?').get(groupId, session.id, groupCutoff())
            : db.prepare('SELECT g.title, u.username FROM groups g JOIN group_registrations r ON r.group_id=g.id JOIN users u ON u.id=r.user_id WHERE g.id=? AND g.owner_id=? AND r.sequence=? AND u.id!=? AND g.starts_at>?').get(groupId, session.id, Number(candidate), session.id, groupCutoff());
          if (!target) return send(res, 404, notice('Group recipient not found.'), session);
          return send(res, 200, `${pageTitle('PRIVATE MESSAGES', 'Send a message.', `Message ${target.username} about ${target.title}.`)}<form method="post" action="/messages/send" class="panel form-grid">${csrf(session)}<input type="hidden" name="recipient" value="${esc(target.username)}">${field('body', 'Message', '', { textarea: true, required: true, max: 2000 })}<p>Messages are not end-to-end encrypted. The recipient can report this message to moderators.</p><button class="button">Send message</button></form>`, session);
        }
        if (!!characterId === !!guildId) return send(res, 404, notice('Public profile not found.'), session);
        const table = characterId ? 'characters' : 'guilds', id = characterId || guildId;
        const target = db.prepare(`SELECT id, name FROM ${table} WHERE id=? AND is_public=1 AND owner_id!=?`).get(id, session.id);
        if (!target) return send(res, 404, notice('Public profile not found.'), session);
        return send(res, 200, `${pageTitle('PRIVATE MESSAGES', 'Send player a message.', `Message the owner of ${target.name}.`)}<form method="post" action="/messages/send" class="panel form-grid">${csrf(session)}<input type="hidden" name="${characterId ? 'character_id' : 'guild_id'}" value="${esc(target.id)}">${field('body', 'Message', '', { textarea: true, required: true, max: 2000 })}<p>Messages are not end-to-end encrypted. The recipient can report this message to moderators.</p><button class="button">Send message</button></form>`, session);
      }
      if (req.method === 'GET' && p === '/messages') {
        if (!session) return send(res, 401, notice('Please sign in first.'), session);
        const pageValue = url.searchParams.get('page') || '0';
        if (!/^\d{1,6}$/.test(pageValue)) return send(res, 400, notice('Invalid page.'), session);
        const page = Number(pageValue);
        const messages = db.prepare('SELECT m.*, u.username FROM private_messages m JOIN users u ON u.id=m.sender_id WHERE m.recipient_id=? ORDER BY m.sent_at DESC, m.id DESC LIMIT 101 OFFSET ?').all(session.id, page * 100);
        const blocks = db.prepare('SELECT u.id, u.username FROM message_blocks b JOIN users u ON u.id=b.blocked_id WHERE b.blocker_id=? ORDER BY u.username').all(session.id);
        const moderatorsAvailable = db.prepare("SELECT EXISTS(SELECT 1 FROM staff_access WHERE rank='owner' OR review_reports=1) AS available").get().available;
        return send(res, 200, inboxView(messages.slice(0, 100), blocks, session, page, messages.length > 100, moderatorsAvailable), session);
      }
      if (req.method === 'GET' && p === '/dashboard' && session) {
        const chars = db.prepare('SELECT * FROM characters WHERE owner_id = ? ORDER BY name COLLATE NOCASE').all(session.id);
        return send(res, 200, `${pageTitle('YOUR ARMORY', `Welcome, ${session.username}.`, 'Manage your characters, privacy and optional public Discord name.')}<div class="actions"><a class="button" href="/characters/new">Add character</a><form method="post" action="/logout">${csrf(session)}<button class="button secondary">Sign out</button></form></div><div class="profile-list spaced">${chars.map(c => `<a class="profile-card" href="/characters/${c.id}"><span class="avatar">${esc(c.name[0].toUpperCase())}</span><div><h3>${esc(c.name)}</h3><p>${esc(c.platform)} / ${esc(c.region)} · ${c.is_public ? 'Public' : 'Private'}</p></div><b>↗</b></a>`).join('') || notice('No characters yet. Add one to begin.')}</div><form class="panel compact" method="post" action="/account">${csrf(session)}${field('discord', 'Public Discord name (optional)', session.discord)}<p class="muted">Shown on all your public character profiles. Leave blank to hide it.</p><button class="button secondary">Save</button></form>`, session);
      }
      if (req.method === 'GET' && p === '/characters/new' && session) return send(res, 200, `${pageTitle('YOUR ARMORY', 'Add a character.', 'Enter your character details. Profiles start private.')} ${characterForm({}, session, '/characters/new')}`, session);
      const match = p.match(/^\/characters\/([a-f0-9-]+)(?:\/(.*))?$/);
      if (match) {
        const c = character(match[1], session);
        if (!c) return send(res, 404, notice('Page not found.'), session);
        const isOwner = owner(c, session), tail = match[2] || '';
        const bm = tail.match(/^builds\/([a-f0-9-]+)(?:\/(.*))?$/);
        const build = bm ? db.prepare('SELECT * FROM builds WHERE id = ? AND character_id = ?').get(bm[1], c.id) : null;
        if (bm && !build) return send(res, 404, notice('Page not found.'), session);
        const base = `/characters/${c.id}`;
        if (req.method === 'GET' && !tail) {
          const builds = db.prepare('SELECT * FROM builds WHERE character_id = ? ORDER BY updated DESC').all(c.id);
          const characterMeta = [
            c.title ? esc(c.title) : null, `Level ${c.level}`, `${c.champion_points} Champion Points`,
            c.mundus ? `Mundus: ${esc(c.mundus)}` : null,
            c.health || c.magicka || c.stamina ? `Attributes ${c.health}/${c.magicka}/${c.stamina}` : null
          ].filter(Boolean).join(' · ');
          const achievements = db.prepare('SELECT * FROM achievements WHERE character_id = ? ORDER BY updated DESC, id').all(c.id);
          const progress = db.prepare('SELECT completed FROM character_trial_progress WHERE character_id = ?').get(c.id);
          const custom = db.prepare('SELECT id,category,name,details FROM achievement_catalog ORDER BY created,id').all();
          return send(res, 200, `<a class="back" href="/characters">← All characters</a>${pageTitle(`${c.platform} / ${c.region} · ${c.is_public ? 'PUBLIC' : 'PRIVATE'}`, c.name, `${c.account_name} · ${c.race} · ${c.class} · ${c.alliance}`)}<div class="meta">${esc(characterMeta)} · Self-reported · Updated ${stamp(c.updated)}${c.discord ? ` · Discord: ${esc(c.discord)}` : ''}</div>${isOwner ? `<div class="actions"><a class="button secondary" href="${base}/edit">Edit profile</a><a class="button" href="${base}/builds/new">Create build</a><a class="button secondary" href="${base}/delete">Delete character</a></div>` : `<div class="actions">${session ? `<a class="button secondary" href="/compare?character=${c.id}">Compare with my character</a>` : '<a class="button secondary" href="/login">Sign in to compare</a>'}<a class="button secondary" href="/messages/compose?character=${c.id}">Send player a message</a></div>`}${equipmentHtml(equipment(c, null), isOwner, base, session)}${achievementsHtml(c.id, achievements, progress, isOwner, session, custom)}<section><div class="section-title"><div><span class="eyebrow">WAYS TO PLAY</span><h2>Builds</h2></div></div><div class="profile-list">${builds.map(b => `<a class="profile-card" href="${base}/builds/${b.id}"><span class="avatar">✦</span><div><h3>${esc(b.name)}</h3><p>${esc(b.category || 'Build')} · Updated ${stamp(b.updated)}</p></div><b>↗</b></a>`).join('') || notice('No builds added yet.')}</div></section>`, session);
        }
        if (req.method === 'GET' && tail === 'edit' && isOwner) return send(res, 200, `${pageTitle('YOUR ARMORY', 'Edit character.', 'Changes are saved to this self-reported profile.')}${holdNotice(db.prepare("SELECT reason FROM moderation_holds WHERE content_type='character' AND content_id=? AND subject_id=? AND released IS NULL").get(c.id, session.id))}${characterForm(c, session, base + '/edit')}`, session);
        if (req.method === 'GET' && tail === 'builds/new' && isOwner) return send(res, 200, `${pageTitle('YOUR ARMORY', 'Create a build.', 'Builds follow their character’s privacy setting.')}${buildForm({}, session, base + '/builds/new')}`, session);
        if (req.method === 'GET' && build && !bm[2]) {
          const details = [
            ['Category', build.category], ['Mundus Stone', build.mundus], ['Skills and bars', build.skills],
            ['Champion Points', build.champion_points], ['Food', build.food], ['Potions', build.potions],
            ['Attributes', build.attributes], ['Consumables', build.consumables], ['Rotation', build.rotation],
            ['Combat strategy', build.strategy], ['Notes', build.notes]
          ].map(([label, text]) => `<article class="panel"><h3>${esc(label)}</h3><p class="preserve">${esc(text || 'Not entered')}</p></article>`).join('');
          return send(res, 200, `<a class="back" href="${base}">← ${esc(c.name)}</a>${pageTitle('CHARACTER BUILD', build.name, `A build by ${c.name}`)}<div class="meta">Self-reported · Updated ${stamp(build.updated)} · ${c.is_public ? 'Public' : 'Private'}</div>${isOwner ? `<div class="actions"><a class="button secondary" href="${base}/builds/${build.id}/edit">Edit build</a><a class="button secondary" href="${base}/builds/${build.id}/delete">Delete build</a></div>` : ''}<div class="details-grid">${details}</div>${equipmentHtml(equipment(c, build.id), isOwner, `${base}/builds/${build.id}`, session)}`, session);
        }
        if (req.method === 'GET' && build && bm[2] === 'edit' && isOwner) return send(res, 200, `${pageTitle('YOUR ARMORY', 'Edit build.', build.name)}${buildForm(build, session, `${base}/builds/${build.id}/edit`)}`, session);
        if (req.method === 'GET' && isOwner && (tail === 'delete' || (build && bm[2] === 'delete'))) {
          const target = build ? `${base}/builds/${build.id}` : base;
          return send(res, 200, `${pageTitle('YOUR ARMORY', build ? 'Delete build?' : 'Delete character?', build ? 'This permanently removes the build and its equipment.' : 'This permanently removes the character, equipment and all builds.')}<form method="post" action="${target}/delete">${csrf(session)}<div class="actions"><button class="button">Confirm deletion</button><a class="button secondary" href="${target}">Cancel</a></div></form>`, session);
        }
      }
      if (req.method === 'POST') {
        const hostOrigin = req.headers.host ? `${req.headers['x-forwarded-proto'] === 'https' ? 'https' : 'http'}://${req.headers.host}` : null;
        const expectedOrigin = origin || hostOrigin;
        if (req.headers.origin && req.headers.origin !== expectedOrigin && req.headers.origin !== `https://${req.headers.host}` && req.headers.origin !== `http://${req.headers.host}`) return send(res, 403, notice('Invalid request origin.'), session);
        if (req.headers['content-type']?.split(';')[0] !== 'application/x-www-form-urlencoded') return send(res, 415, notice('Unsupported request.'), session);
        const data = await readBody(req);
        if (['/register', '/login', '/recover', '/account/recovery', '/admin/access', '/admin/ban', '/admin/ip-bans', '/admin/featured', '/admin/achievement-catalog'].includes(p) || p.startsWith('/moderation/holds/') || p.startsWith('/account/two-factor/')) {
          const key = req.socket.remoteAddress || 'unknown', now = Date.now();
          const recent = (attempts.get(key) || []).filter(t => t > now - 15 * 60 * 1000);
          if (recent.length >= 20) return send(res, 429, notice('Too many attempts. Try again later.'), session);
          recent.push(now); attempts.set(key, recent);
        }
        if (p === '/register' || p === '/login') {
          const username = requireText(data, 'username', 40), password = passwordInput(data);
          if (p === '/register') {
            if (password.length < 12) throw new Error('Password must be at least 12 characters.');
            if (!/^[a-zA-Z0-9_.-]+$/.test(username)) throw new Error('Username may contain letters, numbers, underscores, dots and hyphens.');
            if (db.prepare('SELECT id FROM users WHERE username = ?').get(username)) throw new Error('Username is unavailable.');
            const id = crypto.randomUUID(); db.prepare('INSERT INTO users (id, username, password_hash) VALUES (?, ?, ?)').run(id, username, hashPassword(password));
            return redirect(res, '/dashboard', newSession(id));
          }
          const user = db.prepare('SELECT * FROM users WHERE username = ?').get(username);
          const validPassword = verifyPassword(password, user ? user.password_hash : dummyHash);
          if (!user || !validPassword) throw new Error('Invalid username or password.');
          const factor = db.prepare('SELECT enabled FROM user_two_factor WHERE user_id=?').get(user.id);
          const proof = factor?.enabled ? await consumeTwoFactor(user, (data.get('code') || '').trim(), null) : null;
          if (factor?.enabled && !proof) throw new Error('Invalid username, password or authenticator code.');
          const token = crypto.randomBytes(32).toString('hex');
          const inserted = db.prepare(`INSERT INTO sessions (token_hash, user_id, csrf, expires)
            SELECT ?, id, ?, ? FROM users WHERE id=? AND password_hash=?
            AND NOT EXISTS (SELECT 1 FROM user_bans WHERE user_id=users.id AND active=1)
            AND ((? IS NULL AND NOT EXISTS (SELECT 1 FROM user_two_factor WHERE user_id=users.id AND enabled=1))
              OR (? IS NOT NULL AND EXISTS (SELECT 1 FROM user_two_factor WHERE user_id=users.id AND enabled=1 AND secret=? AND last_counter=?)))`)
            .run(digest(token), crypto.randomBytes(32).toString('hex'), Date.now() + sessionAge * 1000, user.id, user.password_hash, proof?.secret || null, proof?.secret || null, proof?.secret || null, proof?.counter ?? null);
          if (!inserted.changes) throw new Error('Invalid username, password or authenticator code.');
          return redirect(res, '/dashboard', cookie(token, sessionAge));
        }
        if (p === '/recover') {
          const username = requireText(data, 'username', 40), code = requireText(data, 'code', 64), password = passwordInput(data);
          if (password.length < 12) throw new Error('Password must be at least 12 characters.');
          if (!/^[a-f0-9]{64}$/.test(code)) return send(res, 400, notice('Invalid username or recovery code.'), session);
          const tokenHash = digest(code), newHash = hashPassword(password);
          db.exec('BEGIN IMMEDIATE');
          let result;
          try {
            result = db.prepare(`UPDATE users SET password_hash=? WHERE id=(SELECT user_id FROM recovery_codes
              WHERE token_hash=? AND user_id=(SELECT id FROM users WHERE username=?))`).run(newHash, tokenHash, username);
            if (result.changes) {
              db.prepare('DELETE FROM sessions WHERE user_id=(SELECT user_id FROM recovery_codes WHERE token_hash=?)').run(tokenHash);
              db.prepare('DELETE FROM user_two_factor WHERE user_id=(SELECT user_id FROM recovery_codes WHERE token_hash=?)').run(tokenHash);
              db.prepare('DELETE FROM recovery_codes WHERE token_hash=?').run(tokenHash);
            }
            db.exec('COMMIT');
          } catch (error) { db.exec('ROLLBACK'); throw error; }
          if (!result.changes) return send(res, 400, notice('Invalid username or recovery code.'), session);
          return send(res, 200, `${notice('Password reset. All sessions were signed out, two-factor authentication was disabled, and this code was consumed. Sign in and create a new recovery code.')}<p><a href="/login">Sign in</a></p>`, null);
        }
        if (!session) return send(res, 401, notice('Please sign in first.'), session);
        if (data.get('csrf') !== session.csrf) return send(res, 403, notice('Invalid request token.'), session);
        if (p === '/account/two-factor/setup') {
          if (!/^[a-f0-9]{64}$/i.test(mfaKey || '')) return send(res, 503, notice('Two-factor authentication is not configured.'), session);
          const user = db.prepare('SELECT password_hash FROM users WHERE id=?').get(session.id);
          if (!user || !verifyPassword(passwordInput(data), user.password_hash)) return send(res, 400, notice('Invalid password.'), session);
          if (!db.prepare('SELECT 1 FROM recovery_codes WHERE user_id=?').get(session.id)) return send(res, 400, notice('Create a recovery code first.'), session);
          const secret = crypto.getRandomValues(new Uint8Array(20));
          const encrypted = await encryptTwoFactor(secret, session.id, mfaKey);
          const result = db.prepare(`INSERT INTO user_two_factor (user_id,secret,pending_csrf,pending_until)
            SELECT id,?,?,? FROM users WHERE id=? AND password_hash=? AND EXISTS (SELECT 1 FROM sessions WHERE user_id=? AND csrf=? AND expires>?)
              AND EXISTS (SELECT 1 FROM recovery_codes WHERE user_id=users.id)
            ON CONFLICT(user_id) DO UPDATE SET secret=excluded.secret,pending_csrf=excluded.pending_csrf,pending_until=excluded.pending_until,last_counter=-1
            WHERE user_two_factor.enabled=0`).run(encrypted, session.csrf, Date.now() + 600000, session.id, user.password_hash, session.id, session.csrf, Date.now());
          if (!result.changes) return send(res, 403, notice('Setup unavailable. Two-factor authentication may already be enabled.'), session);
          return send(res, 200, `${pageTitle('ACCOUNT SECURITY', 'Add your authenticator.', 'Enter this key manually in your authenticator app.')}<div class="panel"><p>Key: <code>${base32(secret)}</code></p><p>Choose time-based, six digits, 30 seconds. This key is shown only now and expires in 10 minutes if not confirmed. Keep it secret.</p><form method="post" action="/account/two-factor/confirm" class="form-grid">${csrf(session)}${field('code', 'Authenticator code', '', { required: true, max: 6 })}<button class="button">Confirm and enable</button></form></div>`, session);
        }
        if (p === '/account/two-factor/confirm') {
          if (!twoFactorAttempt(session.id)) return send(res, 429, notice('Too many authenticator attempts. Try later.'), session);
          const pending = db.prepare('SELECT * FROM user_two_factor WHERE user_id=? AND enabled=0 AND pending_csrf=? AND pending_until>?').get(session.id, session.csrf, Date.now());
          if (!pending) return send(res, 400, notice('Setup expired or unavailable.'), session);
          const counter = await twoFactorCounter(await decryptTwoFactor(pending.secret, session.id, mfaKey), (data.get('code') || '').trim());
          if (counter === null) return send(res, 400, notice('Invalid authenticator code.'), session);
          const result = db.prepare(`UPDATE user_two_factor SET enabled=1, pending_csrf=NULL, pending_until=NULL, last_counter=?
            WHERE user_id=? AND enabled=0 AND secret=? AND pending_csrf=? AND pending_until>?
            AND EXISTS (SELECT 1 FROM sessions WHERE user_id=? AND csrf=? AND expires>?)
            AND EXISTS (SELECT 1 FROM recovery_codes WHERE user_id=?)`).run(counter, session.id, pending.secret, session.csrf, Date.now(), session.id, session.csrf, Date.now(), session.id);
          if (!result.changes) return send(res, 403, notice('Setup expired or unavailable.'), session);
          db.prepare('DELETE FROM two_factor_attempts WHERE user_id=?').run(session.id);
          db.prepare('DELETE FROM sessions WHERE user_id=? AND csrf!=?').run(session.id, session.csrf);
          return send(res, 200, `${notice('Two-factor authentication enabled. Other sessions were signed out. Wait for a new code before signing in again.')}<p><a href="/account/two-factor">Account security</a></p>`, session);
        }
        if (p === '/account/two-factor/disable') {
          const user = db.prepare('SELECT id,password_hash FROM users WHERE id=?').get(session.id);
          if (!user || !verifyPassword(passwordInput(data), user.password_hash)) return send(res, 400, notice('Invalid password.'), session);
          const proof = await consumeTwoFactor(user, (data.get('code') || '').trim(), session);
          if (!proof) return send(res, 400, notice('Invalid or already used authenticator code.'), session);
          const result = db.prepare(`DELETE FROM user_two_factor WHERE user_id=? AND enabled=1 AND secret=? AND last_counter=?
            AND EXISTS (SELECT 1 FROM users WHERE id=? AND password_hash=?) AND EXISTS (SELECT 1 FROM sessions WHERE user_id=? AND csrf=? AND expires>?)`)
            .run(session.id, proof.secret, proof.counter, session.id, user.password_hash, session.id, session.csrf, Date.now());
          if (!result.changes) return send(res, 403, notice('Two-factor authentication could not be disabled.'), session);
          db.prepare('DELETE FROM sessions WHERE user_id=? AND csrf!=?').run(session.id, session.csrf);
          return send(res, 200, notice('Two-factor authentication disabled. Other sessions were signed out.'), session);
        }
        if (p === '/report') {
          const targetInput = requireText(data, 'target', 2048), reason = requireText(data, 'reason', 1000);
          let target;
          try { target = new URL(targetInput, expectedOrigin || url.origin); } catch { return send(res, 400, notice('Invalid public page URL.'), session); }
          const match = target.pathname.match(/^\/(characters|guilds|groups|communities)\/([a-f0-9-]+)\/?$/);
          if (target.origin !== (expectedOrigin || url.origin) || !match) return send(res, 400, notice('Provide a public character, guild, group, or Discord community URL from this site.'), session);
          const window = Math.floor(Date.now() / 3600000);
          const attempt = db.prepare(`INSERT INTO report_attempts (user_id, window, attempts) VALUES (?, ?, 1)
            ON CONFLICT(user_id) DO UPDATE SET window=excluded.window, attempts=CASE WHEN report_attempts.window=excluded.window THEN report_attempts.attempts+1 ELSE 1 END
            WHERE report_attempts.window!=excluded.window OR report_attempts.attempts<10`).run(session.id, window);
          if (!attempt.changes) return send(res, 429, notice('Report limit reached. Try again later.'), session);
          const spec = reportTargets[match[1]];
          const result = db.prepare(`INSERT INTO content_reports (id, reporter_id, subject_id, content_type, content_id, title, snapshot, reason, created)
            SELECT ?, ?, owner_id, ?, id, ${spec.title}, ${spec.snapshot}, ?, ? FROM ${spec.table}
            WHERE id=? AND ${spec.publicFilter} AND owner_id!=? ON CONFLICT DO NOTHING`)
            .run(crypto.randomUUID(), session.id, spec.type, reason, new Date().toISOString(), match[2], session.id);
          if (!result.changes) return send(res, 404, notice('Public content not found or already reported.'), session);
          return send(res, 200, `${notice('Report submitted for review.')}<p><a href="/">Return home</a></p>`, session);
        }
        const holdAction = p.match(/^\/moderation\/holds\/([a-f0-9-]+)(\/release)?$/);
        if (holdAction) {
          if (!session.can_moderate_content) return send(res, 404, notice('Page not found.'), session);
          const reason = requireText(data, 'reason', 1000), password = passwordInput(data);
          const actor = db.prepare('SELECT password_hash FROM users WHERE id=?').get(session.id);
          if (!actor || !verifyPassword(password, actor.password_hash)) return send(res, 400, notice('Invalid password.'), session);
          const now = new Date().toISOString();
          const result = holdAction[2]
            ? db.prepare(releaseHoldSql).run(session.id, now, reason, holdAction[1], session.id, session.id, session.id, actor.password_hash, session.csrf, Date.now())
            : db.prepare(createHoldSql).run(crypto.randomUUID(), session.id, reason, now, holdAction[1], session.id, session.id, session.id, actor.password_hash, session.csrf, Date.now());
          if (!result.changes) return send(res, 403, notice('Hold action unavailable or not permitted.'), session);
          return redirect(res, '/moderation');
        }
        const contentModeration = p.match(/^\/moderation\/content\/([a-f0-9-]+)$/);
        if (contentModeration) {
          if (!session.is_moderator) return send(res, 404, notice('Page not found.'), session);
          const status = choice(data, 'status', ['Reviewed', 'Dismissed']);
          const result = db.prepare(`UPDATE content_reports SET status=?, reviewer_id=?, reviewed=?
            WHERE id=? AND status='Pending' AND subject_id!=? AND reporter_id!=?
            AND EXISTS (SELECT 1 FROM staff_access a JOIN sessions x ON x.user_id=a.user_id WHERE a.user_id=? AND x.csrf=? AND x.expires>? AND (a.rank='owner' OR a.review_reports=1))`).run(status, session.id, new Date().toISOString(), contentModeration[1], session.id, session.id, session.id, session.csrf, Date.now());
          if (!result.changes) return send(res, 404, notice('Pending report not found.'), session);
          return redirect(res, '/moderation');
        }
        if (p === '/admin/access') {
          if (!session.can_manage_users) return send(res, 404, notice('Page not found.'), session);
          const userId = requireText(data, 'user_id', 64), rank = choice(data, 'rank', ['member', 'steward', 'moderator', 'senior_moderator', 'web_admin', 'administrator']);
          const manage = data.get('manage_users') === '1' ? 1 : 0, review = data.get('review_reports') === '1' ? 1 : 0, moderate = data.get('moderate_content') === '1' ? 1 : 0;
          if ((rank === 'member' && (manage || review || moderate)) || (!['administrator', 'web_admin'].includes(rank) && manage) || (moderate && !review)) return send(res, 400, notice('Invalid permissions for this rank.'), session);
          const password = passwordInput(data), actor = db.prepare('SELECT password_hash FROM users WHERE id=?').get(session.id);
          if (!actor || !verifyPassword(password, actor.password_hash)) return send(res, 400, notice('Invalid password.'), session);
          const result = db.prepare(staffUpdateSql).run(rank, manage, review, moderate, new Date().toISOString(), session.id, userId, actor.password_hash, session.csrf, Date.now(), rank, review, moderate);
          if (!result.changes) return send(res, 403, notice('You cannot make this change.'), session);
          return send(res, 200, `${notice('Permissions updated.')}<p><a href="/admin">Return to administration</a></p>`, session);
        }
        if (p === '/admin/featured') {
          if (!session.can_manage_users) return send(res, 404, notice('Page not found.'), session);
          const type = choice(data, 'type', ['guild', 'event', 'discord']), id = requireText(data, 'id', 64);
          const featured = Number(choice(data, 'featured', ['0', '1']));
          const actor = db.prepare('SELECT password_hash FROM users WHERE id=?').get(session.id);
          if (!actor || !verifyPassword(passwordInput(data), actor.password_hash)) return send(res, 400, notice('Invalid password.'), session);
          const result = db.prepare(`UPDATE ${featuredTables[type]} SET featured=?,featured_by=?,featured_at=? WHERE id=?
            AND EXISTS (SELECT 1 FROM staff_access a JOIN users u ON u.id=a.user_id JOIN sessions x ON x.user_id=a.user_id
              WHERE a.user_id=? AND u.password_hash=? AND x.csrf=? AND x.expires>?
              AND (a.rank='owner' OR (a.rank IN ('administrator','web_admin') AND a.manage_users=1)))`)
            .run(featured, session.id, new Date().toISOString(), id, session.id, actor.password_hash, session.csrf, Date.now());
          if (!result.changes) return send(res, 404, notice('Listing not found or action unavailable.'), session);
          return redirect(res, '/admin/featured');
        }
        if (p === '/admin/ban' || p === '/admin/ip-bans') {
          if (!session.can_manage_users || (p === '/admin/ip-bans' && session.staff_rank !== 'owner')) return send(res, 404, notice('Page not found.'), session);
          const active = Number(choice(data, 'active', ['0', '1'])), reason = requireText(data, 'reason', 1000);
          const actor = db.prepare('SELECT password_hash FROM users WHERE id=?').get(session.id);
          if (!actor || !verifyPassword(passwordInput(data), actor.password_hash)) return send(res, 400, notice('Invalid password.'), session);
          let result;
          if (p === '/admin/ban') {
            const target = requireText(data, 'user_id', 64);
            result = db.prepare(accountBanSql).run(active, reason, new Date().toISOString(), session.id, target, actor.password_hash, session.csrf, Date.now());
          } else {
            const address = canonicalIp(requireText(data, 'address', 45));
            if (!address || (active && (!ip || address === ip))) return send(res, 400, notice('Invalid address or cannot safely block your current address.'), session);
            result = db.prepare(ipBanSql).run(address, active, reason, new Date().toISOString(), session.id, actor.password_hash, session.csrf, Date.now());
          }
          if (!result.changes) return send(res, 403, notice('Ban action unavailable or not permitted.'), session);
          return redirect(res, p === '/admin/ban' ? '/admin' : '/admin/ip-bans');
        }
        if (p === '/admin/achievement-catalog') {
          if (!session.can_manage_users) return send(res, 404, notice('Page not found.'), session);
          const group = choice(data, 'group', ['Trials', 'Arenas', 'Dungeons']), name = requireText(data, 'name', 120);
          const characterId = optionalText(data, 'character', 36);
          if (characterId && !/^[a-f0-9-]{36}$/.test(characterId)) return send(res, 400, notice('Invalid entry request.'), session);
          const details = group === 'Trials'
            ? [optionalText(data, 'partial_1'), optionalText(data, 'partial_2'), optionalText(data, 'hard_mode'), optionalText(data, 'trifecta'), null]
            : group === 'Arenas' ? [null, null, null, optionalText(data, 'trifecta'), 'No-death'] : [null, null, null, requireText(data, 'trifecta')];
          if (trialProgressGroups.find(item => item[0] === group)[1].some(row => row[1].toLowerCase() === name.toLowerCase())) return send(res, 400, notice('That activity already exists.'), session);
          const actor = db.prepare('SELECT password_hash FROM users WHERE id=?').get(session.id);
          if (!actor || !verifyPassword(passwordInput(data), actor.password_hash)) return send(res, 400, notice('Invalid password.'), session);
          const result = db.prepare(`INSERT INTO achievement_catalog (id,category,name,details,created_by,created)
            SELECT ?,?,?,?,?,? WHERE EXISTS (SELECT 1 FROM staff_access a JOIN users u ON u.id=a.user_id JOIN sessions x ON x.user_id=a.user_id
              WHERE a.user_id=? AND u.password_hash=? AND x.csrf=? AND x.expires>?
              AND (a.rank='owner' OR (a.rank IN ('administrator','web_admin') AND a.manage_users=1)))
            AND NOT EXISTS (SELECT 1 FROM achievement_catalog WHERE category=? AND name=? COLLATE NOCASE)`)
            .run(`custom-${crypto.randomUUID()}`, group, name, JSON.stringify(details), session.id, new Date().toISOString(), session.id, actor.password_hash, session.csrf, Date.now(), group, name);
          if (!result.changes) return send(res, 400, notice('Entry already exists or action unavailable.'), session);
          return redirect(res, characterId ? `/characters/${characterId}#achievements` : '/admin');
        }
        if (p === '/account/recovery') {
          const password = passwordInput(data);
          const user = db.prepare('SELECT id,password_hash FROM users WHERE id=?').get(session.id);
          if (!user || !verifyPassword(password, user.password_hash)) return send(res, 400, notice('Invalid password.'), session);
          const factor = db.prepare('SELECT enabled FROM user_two_factor WHERE user_id=?').get(session.id);
          const proof = factor?.enabled ? await consumeTwoFactor(user, (data.get('code') || '').trim(), session) : null;
          if (factor?.enabled && !proof) return send(res, 400, notice('Invalid or already used authenticator code.'), session);
          const code = crypto.randomBytes(32).toString('hex');
          const result = db.prepare(`INSERT INTO recovery_codes (user_id, token_hash, created)
            SELECT id, ?, ? FROM users WHERE id=? AND password_hash=?
            AND EXISTS (SELECT 1 FROM sessions WHERE user_id=? AND csrf=? AND expires>?)
            AND ((? IS NULL AND NOT EXISTS (SELECT 1 FROM user_two_factor WHERE user_id=users.id AND enabled=1))
              OR (? IS NOT NULL AND EXISTS (SELECT 1 FROM user_two_factor WHERE user_id=users.id AND enabled=1 AND secret=? AND last_counter=?)))
            ON CONFLICT(user_id) DO UPDATE SET token_hash=excluded.token_hash, created=excluded.created`)
            .run(digest(code), new Date().toISOString(), session.id, user.password_hash, session.id, session.csrf, Date.now(), proof?.secret || null, proof?.secret || null, proof?.secret || null, proof?.counter ?? null);
          if (!result.changes) return send(res, 403, notice('Session or password changed. Sign in again.'), session);
          return send(res, 200, `${pageTitle('ACCOUNT RECOVERY', 'Save your recovery code.', 'It will not be shown again. Keep it secret.')}<div class="panel"><p><code>${esc(code)}</code></p><p>Creating a new code replaces this one. After using it, create another.</p><a href="/account">Return to account settings</a></div>`, session);
        }
        const moderationAction = p.match(/^\/moderation\/([a-f0-9-]+)$/);
        if (moderationAction) {
          if (!session.is_moderator) return send(res, 404, notice('Page not found.'), session);
          const status = choice(data, 'status', ['Reviewed', 'Dismissed']);
          const result = db.prepare(`UPDATE message_reports SET status=?, reviewer_id=?, reviewed=?
            WHERE id=? AND status='Pending' AND sender_id!=? AND reporter_id!=?
            AND EXISTS (SELECT 1 FROM staff_access a JOIN sessions x ON x.user_id=a.user_id WHERE a.user_id=? AND x.csrf=? AND x.expires>? AND (a.rank='owner' OR a.review_reports=1))`).run(status, session.id, new Date().toISOString(), moderationAction[1], session.id, session.id, session.id, session.csrf, Date.now());
          if (!result.changes) return send(res, 404, notice('Pending report not found.'), session);
          return redirect(res, '/moderation');
        }
        const messageReport = p.match(/^\/messages\/([a-f0-9-]+)\/report$/);
        if (messageReport) {
          const reason = requireText(data, 'reason', 1000), window = Math.floor(Date.now() / 3600000);
          const attempt = db.prepare(`INSERT INTO report_attempts (user_id, window, attempts) VALUES (?, ?, 1)
            ON CONFLICT(user_id) DO UPDATE SET window=excluded.window, attempts=CASE WHEN report_attempts.window=excluded.window THEN report_attempts.attempts+1 ELSE 1 END
            WHERE report_attempts.window!=excluded.window OR report_attempts.attempts<10`).run(session.id, window);
          if (!attempt.changes) return send(res, 429, notice('Report limit reached. Try again later.'), session);
          const result = db.prepare(`INSERT INTO message_reports (id, message_id, reporter_id, sender_id, message_body, reason, created)
            SELECT ?, id, recipient_id, sender_id, body, ?, ? FROM private_messages WHERE id=? AND recipient_id=?
            ON CONFLICT(message_id) DO NOTHING`).run(crypto.randomUUID(), reason, new Date().toISOString(), messageReport[1], session.id);
          if (!result.changes) return send(res, 404, notice('Message not found or already reported.'), session);
          return send(res, 200, `${notice('Report submitted for review.')}<p><a href="/messages">Return to your inbox</a></p>`, session);
        }
        if (p === '/messages/send') {
          const characterId = optionalText(data, 'character_id', 64), guildId = optionalText(data, 'guild_id', 64);
          if (characterId && guildId) return send(res, 400, notice('Choose one recipient.'), session);
          const recipient = characterId || guildId || requireText(data, 'recipient', 40), body = requireText(data, 'body', 2000);
          const window = Math.floor(Date.now() / 3600000);
          const attempt = db.prepare(`INSERT INTO message_attempts (user_id, window, attempts) VALUES (?, ?, 1)
            ON CONFLICT(user_id) DO UPDATE SET window=excluded.window, attempts=CASE WHEN message_attempts.window=excluded.window THEN message_attempts.attempts+1 ELSE 1 END
            WHERE message_attempts.window!=excluded.window OR message_attempts.attempts<20`).run(session.id, window);
          if (!attempt.changes) return send(res, 429, notice('Message limit reached. Try again later.'), session);
          const recipientCondition = characterId ? 'u.id=(SELECT owner_id FROM characters WHERE id=? AND is_public=1)' : guildId ? 'u.id=(SELECT owner_id FROM guilds WHERE id=? AND is_public=1)' : 'u.username=?';
          const result = db.prepare(`INSERT INTO private_messages (id, sender_id, recipient_id, body, sent_at)
            SELECT ?, ?, u.id, ?, ? FROM users u WHERE ${recipientCondition} AND u.id!=?
            AND NOT EXISTS (SELECT 1 FROM message_blocks b WHERE (b.blocker_id=u.id AND b.blocked_id=?) OR (b.blocker_id=? AND b.blocked_id=u.id))`)
            .run(crypto.randomUUID(), session.id, body, new Date().toISOString(), recipient, session.id, session.id, session.id);
          if (!result.changes) return send(res, 400, notice('Unable to deliver message.'), session);
          if (characterId || guildId) return send(res, 200, `${notice('Message sent.')}<p><a href="/messages">Go to your inbox</a></p>`, session);
          return redirect(res, '/messages');
        }
        const messageAction = p.match(/^\/messages\/([a-f0-9-]+)\/(read|delete|block)$/);
        if (messageAction) {
          const [, id, action] = messageAction;
          let result;
          if (action === 'read') result = db.prepare('UPDATE private_messages SET read_at=COALESCE(read_at, ?) WHERE id=? AND recipient_id=?').run(new Date().toISOString(), id, session.id);
          else if (action === 'delete') result = db.prepare('DELETE FROM private_messages WHERE id=? AND recipient_id=?').run(id, session.id);
          else result = db.prepare('INSERT OR IGNORE INTO message_blocks (blocker_id, blocked_id) SELECT recipient_id, sender_id FROM private_messages WHERE id=? AND recipient_id=?').run(id, session.id);
          if (!result.changes) return send(res, 404, notice('Message not found or sender already blocked.'), session);
          return redirect(res, '/messages');
        }
        if (p === '/messages/unblock') {
          const result = db.prepare('DELETE FROM message_blocks WHERE blocker_id=? AND blocked_id=?').run(session.id, requireText(data, 'user_id', 64));
          if (!result.changes) return send(res, 404, notice('Blocked user not found.'), session);
          return redirect(res, '/messages');
        }
        if (p === '/logout') {
          const token = (req.headers.cookie || '').split(';').map(x => x.trim()).find(x => x.startsWith('armory_session=')).slice('armory_session='.length);
          db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(digest(token));
          return redirect(res, '/', cookie('', 0));
        }
        if (p === '/account/delete') {
          if (data.get('confirmation') !== 'DELETE') return send(res, 400, notice('Type DELETE to confirm account deletion.'), session);
          db.prepare('DELETE FROM users WHERE id = ?').run(session.id);
          return redirect(res, '/', cookie('', 0));
        }
        if (p === '/events/new') {
          const guildId = requireText(data, 'guild_id', 64), capacity = optionalInteger(data, 'capacity', 100);
          if (!capacity) throw new Error('Invalid capacity: enter a number between 1 and 100.');
          const id = crypto.randomUUID();
          const result = db.prepare(`INSERT INTO guild_events (id, guild_id, name, description, starts_at, capacity, created)
            SELECT ?, id, ?, ?, ?, ?, ? FROM guilds WHERE id=? AND owner_id=?`).run(id, requireText(data, 'name'), optionalText(data, 'description', 2000), eventStart(data), capacity, new Date().toISOString(), guildId, session.id);
          if (!result.changes) return send(res, 404, notice('Guild not found.'), session);
          return redirect(res, `/events/${id}`);
        }
        const eventEdit = p.match(/^\/events\/([a-f0-9-]+)\/edit$/);
        if (eventEdit) {
          const capacity = optionalInteger(data, 'capacity', 100);
          if (!capacity) throw new Error('Invalid capacity: enter a number between 1 and 100.');
          const result = db.prepare(`UPDATE guild_events SET name=?, description=?, starts_at=?, capacity=?
            WHERE id=? AND guild_id IN (SELECT id FROM guilds WHERE owner_id=?)`).run(requireText(data, 'name'), optionalText(data, 'description', 2000), eventStart(data), capacity, eventEdit[1], session.id);
          if (!result.changes) return send(res, 404, notice('Event not found.'), session);
          return redirect(res, `/events/${eventEdit[1]}`);
        }
        const eventAction = p.match(/^\/events\/([a-f0-9-]+)\/(register|cancel|delete)$/);
        if (eventAction) {
          const [, id, action] = eventAction;
          let result;
          if (action === 'register') {
            result = db.prepare(`INSERT INTO event_registrations (event_id, user_id, role, created)
              SELECT e.id, ?, ?, ? FROM guild_events e JOIN guilds g ON g.id=e.guild_id
              WHERE e.id=? AND g.is_public=1 AND e.starts_at>?
              ON CONFLICT(event_id, user_id) DO UPDATE SET role=excluded.role`).run(session.id, choice(data, 'role', eventRoles), new Date().toISOString(), id, new Date().toISOString());
          } else if (action === 'cancel') {
            result = db.prepare('DELETE FROM event_registrations WHERE event_id=? AND user_id=?').run(id, session.id);
          } else {
            if (data.get('confirm') !== '1') throw new Error('Invalid event deletion confirmation.');
            result = db.prepare('DELETE FROM guild_events WHERE id=? AND guild_id IN (SELECT id FROM guilds WHERE owner_id=?)').run(id, session.id);
          }
          if (!result.changes) return send(res, 404, notice('Event or registration not found.'), session);
          return redirect(res, action === 'register' ? `/events/${id}` : action === 'cancel' ? '/events/mine' : '/events');
        }
          if (p === '/groups/new') {
            const capacity = optionalInteger(data, 'capacity', 100);
            if (!capacity) throw new Error('Invalid capacity: enter a number between 1 and 100.');
            const id = crypto.randomUUID();
            db.prepare(`INSERT INTO groups (id, owner_id, title, description, platform, region, starts_at, capacity, created)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(id, session.id, requireText(data, 'title'), optionalText(data, 'description', 2000),
              choice(data, 'platform', guildPlatforms), choice(data, 'region', serverRegions), eventStart(data), capacity, new Date().toISOString());
            return redirect(res, `/groups/${id}`);
          }
          const groupAction = p.match(/^\/groups\/([a-f0-9-]+)\/(register|cancel|status|delete)$/);
          if (groupAction) {
            const [, id, action] = groupAction;
            let result;
            if (action === 'register') {
              result = db.prepare(`INSERT INTO group_registrations (group_id, user_id, role, created)
                SELECT id, ?, ?, ? FROM groups WHERE id=? AND is_open=1 AND starts_at>?
                ON CONFLICT(group_id, user_id) DO UPDATE SET role=excluded.role`).run(session.id, choice(data, 'role', eventRoles), new Date().toISOString(), id, new Date().toISOString());
            } else if (action === 'cancel') {
              result = db.prepare('DELETE FROM group_registrations WHERE group_id=? AND user_id=? AND group_id IN (SELECT id FROM groups WHERE starts_at>?)').run(id, session.id, groupCutoff());
            } else if (action === 'status') {
              const open = choice(data, 'open', ['0', '1']);
              result = db.prepare('UPDATE groups SET is_open=? WHERE id=? AND owner_id=? AND starts_at>?').run(Number(open), id, session.id, groupCutoff());
            } else {
              if (data.get('confirm') !== '1') throw new Error('Invalid group deletion confirmation.');
              result = db.prepare('DELETE FROM groups WHERE id=? AND owner_id=?').run(id, session.id);
            }
            if (!result.changes) return send(res, 404, notice('Group or registration not found.'), session);
            return redirect(res, action === 'register' || action === 'status' ? `/groups/${id}` : action === 'cancel' ? '/groups/mine' : '/groups');
          }
        if (p === '/applications') {
          const guildId = requireText(data, 'guild_id', 64), message = requireText(data, 'message', 2000);
          const now = new Date().toISOString();
          const result = db.prepare(`INSERT INTO guild_applications (id, guild_id, applicant_id, message, status, created, updated)
            SELECT ?, id, ?, ?, 'Pending', ?, ? FROM guilds
            WHERE id = ? AND is_public = 1 AND recruitment != 'Closed' AND owner_id != ?
            ON CONFLICT(guild_id, applicant_id) DO UPDATE SET message=excluded.message, status='Pending',
              created=excluded.created, updated=excluded.updated WHERE guild_applications.status='Withdrawn'`)
            .run(crypto.randomUUID(), session.id, message, now, now, guildId, session.id);
          if (!result.changes) return send(res, 400, notice('Guild is unavailable or you already have an application.'), session);
          return redirect(res, '/applications');
        }
        const applicationAction = p.match(/^\/applications\/([a-f0-9-]+)\/(withdraw|decision)$/);
        if (applicationAction) {
          const [, id, action] = applicationAction, now = new Date().toISOString();
          const result = action === 'withdraw'
            ? db.prepare(`UPDATE guild_applications SET status='Withdrawn', updated=?
                WHERE id=? AND applicant_id=? AND status='Pending'`).run(now, id, session.id)
            : db.prepare(`UPDATE guild_applications SET status=?, updated=?
                WHERE id=? AND status='Pending' AND guild_id IN (SELECT id FROM guilds WHERE owner_id=?)`)
              .run(choice(data, 'decision', ['Accepted', 'Declined']), now, id, session.id);
          if (!result.changes) return send(res, 404, notice('Application not found or no longer pending.'), session);
          return redirect(res, action === 'withdraw' ? '/applications' : '/recruitment');
        }
        if (p === '/account') { db.prepare('UPDATE users SET discord = ? WHERE id = ?').run(optionalText(data, 'discord'), session.id); return redirect(res, '/dashboard'); }
        const communityAction = p.match(/^\/communities\/([a-f0-9-]+)\/(edit|delete)$/);
        if (p === '/communities/new' || communityAction) {
          const entry = communityAction ? db.prepare('SELECT * FROM discord_communities WHERE id=? AND owner_id=?').get(communityAction[1], session.id) : null;
          if (communityAction && !entry) return send(res, 404, notice('Community not found.'), session);
          if (communityAction && communityAction[2] === 'delete') {
            if (data.get('confirm') !== '1') return send(res, 400, notice('Confirm deletion first.'), session);
            db.prepare('DELETE FROM discord_communities WHERE id=? AND owner_id=?').run(entry.id, session.id);
            return redirect(res, '/communities/mine');
          }
          const invite = discordInvite(requireText(data, 'invite', 2048));
          if (!invite) return send(res, 400, notice('Provide an HTTPS Discord invite URL.'), session);
          const values = [requireText(data, 'name'), optionalText(data, 'description', 2000), invite,
            choice(data, 'platform', ['Any', ...guildPlatforms]), choice(data, 'region', ['Any', 'North America', 'Europe']),
            data.get('is_public') === '1' ? 1 : 0, new Date().toISOString()];
          const id = entry ? entry.id : crypto.randomUUID();
          if (entry) db.prepare('UPDATE discord_communities SET name=?, description=?, invite=?, platform=?, region=?, is_public=?, updated=? WHERE id=? AND owner_id=?').run(...values, id, session.id);
          else db.prepare('INSERT INTO discord_communities (name, description, invite, platform, region, is_public, updated, id, owner_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)').run(...values, id, session.id);
          return redirect(res, `/communities/${id}`);
        }
        const bookmarkAction = p.match(/^\/guild-bookmarks\/([a-f0-9-]+)\/(add|remove)$/);
        if (bookmarkAction) {
          const [, id, action] = bookmarkAction;
          if (action === 'remove') {
            db.prepare('DELETE FROM guild_bookmarks WHERE user_id=? AND guild_id=?').run(session.id, id);
            return redirect(res, '/guild-bookmarks');
          }
          const result = db.prepare(`INSERT INTO guild_bookmarks (user_id, guild_id, created)
            SELECT ?, id, ? FROM guilds WHERE id=? AND is_public=1 AND owner_id!=?
            AND (SELECT COUNT(*) FROM guild_bookmarks WHERE user_id=?)<100
            ON CONFLICT(user_id, guild_id) DO NOTHING`).run(session.id, new Date().toISOString(), id, session.id, session.id);
          if (!result.changes && !db.prepare('SELECT 1 FROM guild_bookmarks b JOIN guilds g ON g.id=b.guild_id WHERE b.user_id=? AND b.guild_id=? AND g.is_public=1').get(session.id, id)) return send(res, 400, notice('Guild is unavailable or your bookmark limit is reached.'), session);
          return redirect(res, `/guilds/${id}`);
        }
        if (p === '/guilds/new' || p.match(/^\/guilds\/[a-f0-9-]+\/edit$/)) {
          const gm = p.match(/^\/guilds\/([a-f0-9-]+)\/edit$/);
          const existing = gm ? guild(gm[1], session) : null;
          if (gm && (!existing || existing.owner_id !== session.id)) return send(res, 404, notice('Guild not found.'), session);
          const accent = (data.get('accent') || '').trim();
          if (accent && !/^#[0-9a-f]{6}$/i.test(accent)) throw new Error('Accent must be a six-digit hex color.');
          const values = [
            requireText(data, 'name'), optionalText(data, 'description', 6000),
            choice(data, 'platform', guildPlatforms), choice(data, 'region', serverRegions),
            choice(data, 'alliance', alliances), optionalInteger(data, 'member_count', 100000),
            choice(data, 'activity', ['Low', 'Moderate', 'Active', 'Very Active']),
            choice(data, 'recruitment', ['Open', 'Limited', 'Closed']),
            choice(data, 'language', languages), data.get('voice_required') === '1' ? 1 : 0,
            data.get('beginner_friendly') === '1' ? 1 : 0, optionalInteger(data, 'min_cp', 3600),
            optionalUrl(data, 'discord'), optionalUrl(data, 'website'), accent || '#d8b77c',
            data.get('is_public') === '1' ? 1 : 0, optionalText(data, 'house_name', 120),
            optionalText(data, 'house_visit', 2000), new Date().toISOString()
          ];
          const id = existing ? existing.id : crypto.randomUUID();
          if (existing) db.prepare('UPDATE guilds SET name=?, description=?, platform=?, region=?, alliance=?, member_count=?, activity=?, recruitment=?, language=?, voice_required=?, beginner_friendly=?, min_cp=?, discord=?, website=?, accent=?, is_public=?, house_name=?, house_visit=?, updated=? WHERE id=? AND owner_id=?').run(...values, id, session.id);
          else db.prepare('INSERT INTO guilds (name, description, platform, region, alliance, member_count, activity, recruitment, language, voice_required, beginner_friendly, min_cp, discord, website, accent, is_public, house_name, house_visit, updated, id, owner_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)').run(...values, id, session.id);
          db.prepare('DELETE FROM guild_focuses WHERE guild_id = ?').run(id);
          const focusValues = data.getAll('focus').filter(f => guildFocuses.includes(f));
          for (const focus of [...new Set(focusValues)]) db.prepare('INSERT INTO guild_focuses (guild_id, focus) VALUES (?, ?)').run(id, focus);
          return redirect(res, `/guilds/${id}`);
        }
        if (p === '/characters/new' || (match && match[2] === 'edit')) {
          const c = match ? character(match[1], session) : null;
          if (match && !owner(c, session)) return send(res, 404, notice('Page not found.'), session);
          const values = [
            requireText(data, 'name'), requireText(data, 'account_name'),
            choice(data, 'platform', platforms), choice(data, 'region', regions),
            choice(data, 'alliance', alliances), choice(data, 'class', classes), choice(data, 'race', races),
            optionalText(data, 'title'), optionalInteger(data, 'level', 50), optionalInteger(data, 'champion_points', 3600),
            optionalText(data, 'mundus'), optionalInteger(data, 'health', 100000), optionalInteger(data, 'magicka', 100000),
            optionalInteger(data, 'stamina', 100000), optionalText(data, 'portrait', 2048),
            data.get('is_public') === '1' ? 1 : 0, new Date().toISOString()
          ];
          const id = c ? c.id : crypto.randomUUID();
          if (c) db.prepare('UPDATE characters SET name=?, account_name=?, platform=?, region=?, alliance=?, class=?, race=?, title=?, level=?, champion_points=?, mundus=?, health=?, magicka=?, stamina=?, portrait=?, is_public=?, updated=? WHERE id=? AND owner_id=?').run(...values, id, session.id);
          else db.prepare('INSERT INTO characters (name, account_name, platform, region, alliance, class, race, title, level, champion_points, mundus, health, magicka, stamina, portrait, is_public, updated, id, owner_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)').run(...values, id, session.id);
          return redirect(res, `/characters/${id}`);
        }
        if (match) {
          const c = character(match[1], session);
          if (!owner(c, session)) return send(res, 404, notice('Page not found.'), session);
          const base = `/characters/${c.id}`, tail = match[2] || '';
          if (tail === 'achievements/progress') {
            const selected = data.getAll('completed');
            const keys = progressKeys(progressGroups(db.prepare('SELECT id,category,name,details FROM achievement_catalog ORDER BY created,id').all()));
            if (data.get('progress_form') !== '1' || selected.length > keys.size || selected.some(key => !keys.has(key)) || new Set(selected).size !== selected.length) throw new Error('Invalid achievement progress.');
            db.prepare(`INSERT INTO character_trial_progress (character_id, completed, updated) VALUES (?, ?, ?)
              ON CONFLICT(character_id) DO UPDATE SET completed=excluded.completed, updated=excluded.updated`).run(c.id, JSON.stringify(selected), new Date().toISOString());
            return redirect(res, `${base}#achievements`);
          }
          const achievementAction = tail.match(/^achievements(?:\/([a-f0-9-]+)\/(edit|delete))?$/);
          if (achievementAction) {
            const [, achievementId, action] = achievementAction;
            if (achievementId && !db.prepare('SELECT id FROM achievements WHERE id = ? AND character_id = ?').get(achievementId, c.id)) return send(res, 404, notice('Achievement not found.'), session);
            if (action === 'delete') db.prepare('DELETE FROM achievements WHERE id = ? AND character_id = ?').run(achievementId, c.id);
            else {
              const values = [requireText(data, 'name'), choice(data, 'scope', ['Unknown', 'Account-wide', 'Character-specific']), optionalText(data, 'notes', 1000), new Date().toISOString()];
              if (achievementId) db.prepare('UPDATE achievements SET name = ?, scope = ?, notes = ?, updated = ? WHERE id = ? AND character_id = ?').run(...values, achievementId, c.id);
              else db.prepare('INSERT INTO achievements (name, scope, notes, updated, id, character_id) VALUES (?, ?, ?, ?, ?, ?)').run(...values, crypto.randomUUID(), c.id);
            }
            return redirect(res, base);
          }
          const showcaseAction = tail.match(/^showcases\/(crafting|collection)(?:\/([a-f0-9-]+)\/(edit|delete))?$/);
          if (showcaseAction) {
            const [, kind, entryId, action] = showcaseAction;
            if (entryId && !db.prepare('SELECT id FROM character_showcases WHERE id = ? AND character_id = ? AND kind = ?').get(entryId, c.id, kind)) return send(res, 404, notice('Entry not found.'), session);
            if (action === 'delete') db.prepare('DELETE FROM character_showcases WHERE id = ? AND character_id = ? AND kind = ?').run(entryId, c.id, kind);
            else {
              const values = [requireText(data, 'name'), choice(data, 'scope', ['Unknown', 'Account-wide', 'Character-specific']), optionalText(data, 'notes', 1000), new Date().toISOString()];
              if (entryId) db.prepare('UPDATE character_showcases SET name = ?, scope = ?, notes = ?, updated = ? WHERE id = ? AND character_id = ? AND kind = ?').run(...values, entryId, c.id, kind);
              else db.prepare('INSERT INTO character_showcases (name, scope, notes, updated, id, character_id, kind) VALUES (?, ?, ?, ?, ?, ?, ?)').run(...values, crypto.randomUUID(), c.id, kind);
            }
            return redirect(res, base);
          }
          const bm = tail.match(/^builds\/([a-f0-9-]+)(?:\/(.*))?$/);
          const b = bm ? db.prepare('SELECT * FROM builds WHERE id=? AND character_id=?').get(bm[1], c.id) : null;
          if (bm && !b) return send(res, 404, notice('Page not found.'), session);
          if (tail === 'delete') { db.prepare('DELETE FROM characters WHERE id=? AND owner_id=?').run(c.id, session.id); return redirect(res, '/dashboard'); }
          if (b && bm[2] === 'delete') { db.prepare('DELETE FROM builds WHERE id=? AND character_id=?').run(b.id, c.id); return redirect(res, base); }
          if (tail === 'builds/new' || (b && bm[2] === 'edit')) {
            const category = (data.get('category') || '').trim();
            if (category && !buildCategories.includes(category)) throw new Error('Invalid build category.');
            const values = [
              requireText(data, 'name'), ...['skills', 'champion_points', 'consumables', 'rotation', 'notes'].map(k => optionalText(data, k, 4000)),
              category, optionalText(data, 'mundus'), optionalText(data, 'food'), optionalText(data, 'potions'),
              optionalText(data, 'attributes', 4000), optionalText(data, 'strategy', 4000), new Date().toISOString()
            ];
            const id = b ? b.id : crypto.randomUUID();
            if (b) db.prepare('UPDATE builds SET name=?, skills=?, champion_points=?, consumables=?, rotation=?, notes=?, category=?, mundus=?, food=?, potions=?, attributes=?, strategy=?, updated=? WHERE id=? AND character_id=?').run(...values, id, c.id);
            else db.prepare('INSERT INTO builds (name, skills, champion_points, consumables, rotation, notes, category, mundus, food, potions, attributes, strategy, updated, id, character_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)').run(...values, id, c.id);
            return redirect(res, `${base}/builds/${id}`);
          }
          const gearAction = b ? bm[2] : tail;
          if (gearAction === 'equipment' || gearAction === 'equipment/delete') {
            const slot = choice(data, 'slot', slots), target = b ? `${base}/builds/${b.id}` : base;
            const filter = b ? 'build_id = ?' : 'build_id IS NULL';
            const args = b ? [c.id, b.id] : [c.id];
            if (gearAction === 'equipment/delete') db.prepare(`DELETE FROM equipment WHERE character_id = ? AND ${filter} AND slot = ?`).run(...args, slot);
            else {
              const two = data.get('two_handed') === '1';
              if (two && !['Front main hand', 'Back main hand'].includes(slot)) throw new Error('Only a main-hand weapon can be two-handed.');
              const items = equipment(c, b?.id);
              const bar = slot.split(' ')[0];
              if (two && items.some(i => i.slot === `${bar} off hand`)) throw new Error('Remove the off-hand item before equipping a two-handed weapon.');
              if (slot.endsWith('off hand') && items.some(i => i.slot === `${bar} main hand` && i.two_handed)) throw new Error('Remove the two-handed weapon before equipping an off-hand item.');
              const values = [requireText(data, 'name'), ...['set_name', 'item_type', 'quality', 'trait', 'enchantment'].map(k => optionalText(data, k)), optionalText(data, 'details', 1000), two ? 1 : 0];
              db.exec('BEGIN');
              try {
                db.prepare(`DELETE FROM equipment WHERE character_id = ? AND ${filter} AND slot = ?`).run(...args, slot);
                db.prepare('INSERT INTO equipment (id, character_id, build_id, slot, name, set_name, item_type, quality, trait, enchantment, details, two_handed) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)').run(crypto.randomUUID(), c.id, b?.id || null, slot, ...values);
                db.exec('COMMIT');
              } catch (err) { db.exec('ROLLBACK'); throw err; }
            }
            const now = new Date().toISOString();
            if (b) db.prepare('UPDATE builds SET updated = ? WHERE id = ?').run(now, b.id);
            else db.prepare('UPDATE characters SET updated = ? WHERE id = ?').run(now, c.id);
            return redirect(res, target);
          }
        }
      }
      return send(res, 404, notice('Page not found.'), session);
    } catch (err) {
      if (err.message?.includes('content_on_hold')) return send(res, 403, notice('This listing is on hold and cannot be published.'), session);
      if (err.message && /^(Please provide|Invalid |Password |Username |Only |Remove |.* is too long)/.test(err.message)) return send(res, 400, `${notice(err.message)}<p><a href="/dashboard">Return to your armory</a></p>`, session);
      console.error(err);
      if (!res.headersSent) send(res, 500, notice('An unexpected error occurred.'), session);
      else res.end();
    }
  };
}

if (require.main === module) {
  const filename = process.env.ARMORY_DB || path.join(__dirname, 'data', 'armory.sqlite');
  fs.mkdirSync(path.dirname(path.resolve(filename)), { recursive: true });
  const db = openDatabase(filename);
  cleanupGroups(db);
  setInterval(() => {
    try { cleanupGroups(db); } catch (error) { console.error('Group cleanup failed:', error); }
  }, 60000).unref();
  const app = createApp(db, { secureCookies: process.env.SECURE_COOKIES === '1', publicOrigin: process.env.PUBLIC_ORIGIN });
  const host = process.env.HOST || '127.0.0.1', port = Number(process.env.PORT || 3000);
  http.createServer(app).listen(port, host, () => console.log(`Tamriel Armory listening on http://${host}:${port}`));
}
module.exports = { openDatabase, createApp, setCounts, hashPassword, verifyPassword };

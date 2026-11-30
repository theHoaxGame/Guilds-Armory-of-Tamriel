'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { randomUUID, createHash } = require('node:crypto');
const { openDatabase, createApp } = require('./server');

async function exerciseAdministration(request, db) {
  const password = 'a secure password';
  async function get(url, cookie = '') {
    const r = await request(url, { headers: { cookie } });
    return { status: r.status, text: await r.text() };
  }
  async function post(url, values, cookie = '') {
    const r = await request(url, { method: 'POST', headers: { cookie, 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(values), redirect: 'manual' });
    return { status: r.status, text: await r.text(), cookie: r.headers.get('set-cookie')?.split(';')[0] };
  }
  async function register(username) {
    const user = await post('/register', { username, password });
    assert.equal(user.status, 303);
    user.csrf = (await get('/dashboard', user.cookie)).text.match(/name="csrf" value="([^"]+)"/)[1];
    user.id = db.prepare('SELECT id FROM users WHERE username=?').get(username).id;
    return user;
  }
  const owner = await register('staff_owner'), admin = await register('staff_admin'), mod = await register('staff_mod'), member = await register('staff_member');
  db.prepare("INSERT INTO staff_access (user_id, rank, updated_at) VALUES (?, 'owner', ?)").run(owner.id, new Date().toISOString());
  assert.equal((await get('/admin', member.cookie)).status, 404);
  assert.doesNotMatch((await get('/', member.cookie)).text, /href="\/admin"/);
  assert.match((await get('/', owner.cookie)).text, /href="\/admin"/);
  assert.match((await get('/admin', owner.cookie)).text, /staff_admin/);
  const change = (actor, target, rank, extra = {}) => post('/admin/access', { csrf: actor.csrf, password, user_id: target.id, rank, ...extra }, actor.cookie);
  assert.equal((await change(member, owner, 'administrator', { manage_users: '1' })).status, 404);
  assert.equal((await change(owner, admin, 'administrator', { csrf: 'invalid' })).status, 403);
  assert.equal((await change(owner, admin, 'administrator', { password: 'wrong password' })).status, 400);
  assert.equal((await change(owner, owner, 'member')).status, 403);
  assert.equal((await change(owner, admin, 'administrator', { manage_users: '1' })).status, 200);
  assert.equal((await get('/admin', admin.cookie)).status, 200);
  assert.equal((await change(admin, owner, 'member')).status, 403);
  assert.equal((await change(admin, admin, 'moderator')).status, 403);
  assert.equal((await change(admin, mod, 'administrator', { manage_users: '1' })).status, 403);
  assert.equal((await change(admin, mod, 'moderator', { review_reports: '1' })).status, 403);
  assert.equal((await change(owner, admin, 'administrator', { manage_users: '1', review_reports: '1' })).status, 200);
  assert.equal((await change(admin, mod, 'moderator', { review_reports: '1' })).status, 200);
  assert.equal((await get('/moderation', mod.cookie)).status, 200);
  assert.equal((await change(admin, member, 'member', { review_reports: '1' })).status, 400);
  assert.equal((await change(admin, mod, 'member')).status, 200);
  assert.equal((await get('/moderation', mod.cookie)).status, 404);
  assert.equal((await change(owner, admin, 'administrator')).status, 200);
  assert.equal((await get('/admin', admin.cookie)).status, 404);
  assert.equal(db.prepare('SELECT count(*) AS n FROM staff_audit').get().n, 5);
}

async function exerciseModeration(request, db) {
  const password = 'a secure password';
  async function get(url, cookie = '') {
    const r = await request(url, { headers: { cookie } });
    return { status: r.status, text: await r.text() };
  }
  async function post(url, values, cookie = '') {
    const r = await request(url, { method: 'POST', headers: { cookie, 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(values), redirect: 'manual' });
    return { status: r.status, text: await r.text(), cookie: r.headers.get('set-cookie')?.split(';')[0] };
  }
  async function register(username) {
    const user = await post('/register', { username, password });
    assert.equal(user.status, 303);
    user.csrf = (await get('/dashboard', user.cookie)).text.match(/name="csrf" value="([^"]+)"/)[1];
    user.id = db.prepare('SELECT id FROM users WHERE username=?').get(username).id;
    return user;
  }
  const owner = await register('staff_owner'), admin = await register('staff_admin'), mod = await register('staff_mod'), member = await register('staff_member');
  db.prepare("INSERT INTO staff_access (user_id, rank, updated_at) VALUES (?, 'owner', ?)").run(owner.id, new Date().toISOString());
  const change = (actor, target, rank, extra = {}) => post('/admin/access', { csrf: actor.csrf, password, user_id: target.id, rank, ...extra }, actor.cookie);
  const reporter = await register('staff_reporter');
  assert.equal((await change(owner, admin, 'administrator', { manage_users: '1', review_reports: '1' })).status, 200);
  assert.equal((await change(admin, mod, 'moderator', { review_reports: '1', moderate_content: '1' })).status, 403);
  assert.equal((await change(owner, mod, 'moderator', { moderate_content: '1' })).status, 400);
  assert.equal((await change(owner, mod, 'moderator', { review_reports: '1', moderate_content: '1' })).status, 200);
  assert.equal(db.prepare('SELECT moderate_content FROM staff_audit ORDER BY id DESC LIMIT 1').get().moderate_content, 1);
  const characterId = randomUUID(), guildId = randomUUID(), discordId = randomUUID();
  const now = new Date().toISOString();
  db.prepare("INSERT INTO characters (id,owner_id,name,account_name,platform,region,alliance,class,race,is_public,updated) VALUES (?,?,'Hero','@hero','PC/Mac','NA','Aldmeri Dominion','Arcanist','Khajiit',1,?)").run(characterId, member.id, now);
  db.prepare("INSERT INTO guilds (id,owner_id,name,platform,region,alliance,is_public,updated) VALUES (?,?,'Guild','PC/Mac','North America','Aldmeri Dominion',1,?)").run(guildId, member.id, now);
  db.prepare("INSERT INTO discord_communities (id,owner_id,name,invite,platform,region,is_public,updated) VALUES (?,?,'Community','https://discord.gg/example','Any','Any',1,?)").run(discordId, member.id, now);
  const reports = [['character', characterId, 'characters'], ['guild', guildId, 'guilds'], ['discord', discordId, 'discord_communities']].map(([type, id, table]) => {
    const reportId = randomUUID();
    db.prepare("INSERT INTO content_reports (id,reporter_id,subject_id,content_type,content_id,title,snapshot,reason,created) VALUES (?,?,?,?,?,'Title','Snapshot','Report',?)").run(reportId, reporter.id, member.id, type, id, now);
    return { type, id, table, reportId };
  });
  const form = (actor, extra = {}) => ({ csrf: actor.csrf, password, reason: '<Reason>', ...extra });
  const first = reports[0];
  assert.equal((await post(`/moderation/holds/${first.reportId}`, form(admin), admin.cookie)).status, 404);
  assert.equal((await post(`/moderation/holds/${first.reportId}`, form(mod, { password: 'wrong' }), mod.cookie)).status, 400);
  assert.equal((await post(`/moderation/holds/${first.reportId}`, form(owner), owner.cookie)).status, 303);
  const hold = db.prepare('SELECT * FROM moderation_holds WHERE report_id=?').get(first.reportId);
  assert.equal(hold.actor_id, owner.id);
  assert.equal((await get(`/characters/${first.id}`)).status, 404);
  assert.equal((await get(`/characters/${first.id}`, member.cookie)).status, 200);
  assert.match((await get(`/characters/${first.id}/edit`, member.cookie)).text, /&lt;Reason&gt;/);
  assert.equal((await post(`/moderation/holds/${first.reportId}`, form(owner), owner.cookie)).status, 403);
  assert.equal((await post(`/moderation/holds/${hold.id}/release`, form(admin), admin.cookie)).status, 404);
  assert.equal((await post(`/moderation/holds/${hold.id}/release`, form(mod), mod.cookie)).status, 303);
  assert.equal(db.prepare('SELECT release_reason FROM moderation_holds WHERE id=?').get(hold.id).release_reason, '<Reason>');
  assert.equal(db.prepare('SELECT is_public FROM characters WHERE id=?').get(first.id).is_public, 0);
  for (const r of reports) {
    db.prepare(`UPDATE ${r.table} SET is_public=1 WHERE id=?`).run(r.id);
    assert.equal((await post(`/moderation/holds/${r.reportId}`, form(mod), mod.cookie)).status, 303);
    assert.equal(db.prepare(`SELECT is_public FROM ${r.table} WHERE id=?`).get(r.id).is_public, 0);
    assert.throws(() => db.prepare(`UPDATE ${r.table} SET is_public=1 WHERE id=?`).run(r.id), /content_on_hold/);
  }
  const edit = await get(`/characters/${first.id}/edit`, member.cookie);
  const region = edit.text.includes('value="NA"') ? 'NA' : 'North America';
  const profile = { csrf: member.csrf, name: 'Hero', account_name: '@hero', platform: 'PC/Mac', region, alliance: 'Aldmeri Dominion', class: 'Arcanist', race: 'Khajiit' };
  assert.equal((await post(`/characters/${first.id}/edit`, { ...profile, is_public: '1' }, member.cookie)).status, 403);
  assert.equal((await post(`/characters/${first.id}/edit`, profile, member.cookie)).status, 303);
  const blockedHold = db.prepare('SELECT id FROM moderation_holds WHERE report_id=? AND released IS NULL').get(first.reportId).id;
  db.prepare("INSERT INTO staff_access (user_id, rank, review_reports, updated_at) VALUES (?, 'moderator', 1, ?)").run(member.id, now);
  assert.equal((await post(`/moderation/holds/${blockedHold}/release`, form(mod), mod.cookie)).status, 403);
  assert.equal((await post(`/moderation/holds/${blockedHold}/release`, form(owner), owner.cookie)).status, 303);
}

async function exerciseFeatured(request, db) {
  const password = 'a secure password';
  async function get(url, cookie = '') {
    const r = await request(url, { headers: { cookie } });
    return { status: r.status, text: await r.text() };
  }
  async function post(url, values, cookie = '') {
    const r = await request(url, { method: 'POST', headers: { cookie, 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(values), redirect: 'manual' });
    return { status: r.status, cookie: r.headers.get('set-cookie')?.split(';')[0] };
  }
  async function register(username) {
    const user = await post('/register', { username, password });
    assert.equal(user.status, 303);
    user.csrf = (await get('/dashboard', user.cookie)).text.match(/name="csrf" value="([^"]+)"/)[1];
    user.id = db.prepare('SELECT id FROM users WHERE username=?').get(username).id;
    return user;
  }
  const owner = await register('featured_owner'), member = await register('featured_member');
  const now = new Date().toISOString(), future = '2099-01-01T00:00:00.000Z', past = '2000-01-01T00:00:00.000Z';
  db.prepare("INSERT INTO staff_access (user_id,rank,updated_at) VALUES (?,'owner',?)").run(owner.id, now);
  const guild = randomUUID(), normalGuild = randomUUID(), privateGuild = randomUUID(), event = randomUUID(), normalEvent = randomUUID(), privateEvent = randomUUID(), pastEvent = randomUUID(), discord = randomUUID(), normalDiscord = randomUUID();
  for (const [id, name, visible] of [[guild, 'Featured guild', 1], [normalGuild, 'Ordinary guild', 1], [privateGuild, 'Secret guild', 0]]) {
    db.prepare("INSERT INTO guilds (id,owner_id,name,platform,region,alliance,is_public,updated,member_count) VALUES (?, ?, ?, 'PC/Mac', 'North America', 'Aldmeri Dominion', ?, ?, 1)").run(id, member.id, name, visible, now);
  }
  for (const [id, name, date] of [[event, 'Featured event', future], [pastEvent, 'Past featured event', past]]) {
    db.prepare("INSERT INTO guild_events (id,guild_id,name,starts_at,capacity,created) VALUES (?,?,?,?,12,?)").run(id, guild, name, date, now);
  }
  db.prepare("INSERT INTO guild_events (id,guild_id,name,starts_at,capacity,created) VALUES (?,?,?,?,12,?)").run(normalEvent, guild, 'Ordinary event', '2098-01-01T00:00:00.000Z', now);
  db.prepare("INSERT INTO guild_events (id,guild_id,name,starts_at,capacity,created) VALUES (?,?,?,?,12,?)").run(privateEvent, privateGuild, 'Secret event', future, now);
  for (const [id, name] of [[discord, 'Featured discord'], [normalDiscord, 'Ordinary discord']]) {
    db.prepare("INSERT INTO discord_communities (id,owner_id,name,invite,platform,region,is_public,updated) VALUES (?,?,?,'https://discord.gg/example','Any','Any',1,?)").run(id, member.id, name, now);
  }
  const toggle = (actor, type, id, featured, extra = {}) => post('/admin/featured', { csrf: actor.csrf, password, type, id, featured: String(featured), ...extra }, actor.cookie);
  assert.equal((await get('/admin/featured', member.cookie)).status, 404);
  assert.equal((await toggle(member, 'guild', guild, 1)).status, 404);
  assert.equal((await toggle(owner, 'guild', guild, 1, { csrf: 'invalid' })).status, 403);
  assert.equal((await toggle(owner, 'guild', guild, 1, { password: 'wrong password' })).status, 400);
  for (const [type, id] of [['guild', guild], ['guild', privateGuild], ['event', event], ['event', privateEvent], ['event', pastEvent], ['discord', discord]]) {
    assert.equal((await toggle(owner, type, id, 1)).status, 303);
  }
  assert.equal(db.prepare('SELECT count(*) AS n FROM featured_audit').get().n, 6);
  assert.match((await get('/admin/featured?q=Featured', owner.cookie)).text, /Featured guild/);
  const guildPage = (await get('/guilds')).text;
  assert.ok(guildPage.indexOf('Featured guild') < guildPage.indexOf('Ordinary guild'));
  assert.doesNotMatch(guildPage, /Secret guild/);
  assert.match(guildPage, /class="eyebrow">Featured/);
  const eventPage = (await get('/events')).text;
  assert.match(eventPage, /Featured event/);
  assert.ok(eventPage.indexOf('Featured event') < eventPage.indexOf('Ordinary event'));
  assert.doesNotMatch(eventPage, /Secret event/);
  assert.doesNotMatch(eventPage, /Past featured event/);
  const discordPage = (await get('/communities')).text;
  assert.ok(discordPage.indexOf('Featured discord') < discordPage.indexOf('Ordinary discord'));
  assert.equal((await toggle(owner, 'guild', guild, 0)).status, 303);
  assert.equal(db.prepare('SELECT featured FROM guilds WHERE id=?').get(guild).featured, 0);
  assert.equal(db.prepare('SELECT count(*) AS n FROM featured_audit').get().n, 7);
}

async function exerciseAchievementCatalog(request, db) {
  const password = 'a secure password';
  async function get(url, cookie = '') {
    const r = await request(url, { headers: { cookie } });
    return { status: r.status, text: await r.text() };
  }
  async function post(url, values, cookie = '') {
    const r = await request(url, { method: 'POST', headers: { cookie, 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(values), redirect: 'manual' });
    return { status: r.status, cookie: r.headers.get('set-cookie')?.split(';')[0] };
  }
  async function register(username) {
    const user = await post('/register', { username, password });
    assert.equal(user.status, 303);
    user.csrf = (await get('/dashboard', user.cookie)).text.match(/name="csrf" value="([^"]+)"/)[1];
    user.id = db.prepare('SELECT id FROM users WHERE username=?').get(username).id;
    return user;
  }
  const admin = await register('catalog_admin'), member = await register('catalog_member');
  const now = new Date().toISOString(), characterId = randomUUID(), profile = `/characters/${characterId}`;
  db.prepare("INSERT INTO staff_access (user_id,rank,updated_at) VALUES (?,'owner',?)").run(admin.id, now);
  db.prepare("INSERT INTO characters (id,owner_id,name,account_name,platform,region,alliance,class,race,is_public,updated) VALUES (?,?,'Hero','@hero','PC/Mac','NA','Aldmeri Dominion','Arcanist','Khajiit',1,?)").run(characterId, member.id, now);
  assert.doesNotMatch((await get(profile, member.cookie)).text, /Add Trials entry|Add Arenas entry|Add Dungeons entry/);
  for (const group of ['Trials', 'Arenas', 'Dungeons']) assert.match((await get(profile, admin.cookie)).text, new RegExp(`Add ${group} entry`));
  const add = (actor, values) => post('/admin/achievement-catalog', values, actor.cookie);
  const base = { csrf: admin.csrf, password, character: characterId };
  assert.equal((await add(member, { ...base, csrf: member.csrf, group: 'Trials', name: 'No permission' })).status, 404);
  assert.equal((await add(admin, { ...base, csrf: 'bad', group: 'Trials', name: 'Bad token' })).status, 403);
  assert.equal((await add(admin, { ...base, group: 'Trials', name: 'Sunspire' })).status, 400);
  assert.equal((await add(admin, { ...base, group: 'Dungeons', name: 'Invalid dungeon' })).status, 400);
  for (const entry of [
    { group: 'Trials', name: 'New trial', partial_1: 'First boss', hard_mode: 'Final boss', trifecta: 'Trial title' },
    { group: 'Arenas', name: 'New arena', trifecta: 'Arena title' },
    { group: 'Dungeons', name: 'New dungeon', trifecta: 'Dungeon title' }
  ]) assert.equal((await add(admin, { ...base, ...entry })).status, 303);
  assert.equal((await add(admin, { ...base, group: 'Trials', name: 'NEW TRIAL' })).status, 400);
  const rows = db.prepare('SELECT id,category FROM achievement_catalog').all();
  const trial = rows.find(row => row.category === 'Trials').id;
  const arena = rows.find(row => row.category === 'Arenas').id;
  const dungeon = rows.find(row => row.category === 'Dungeons').id;
  const changed = new URLSearchParams({ csrf: member.csrf, progress_form: '1' });
  for (const key of [`${trial}:1`, `${arena}:5`, `${dungeon}:4`]) changed.append('completed', key);
  assert.equal((await post(`${profile}/achievements/progress`, changed, member.cookie)).status, 303);
  const publicPage = (await get(profile)).text;
  for (const label of ['New trial', 'First boss', 'New arena', 'Arena title', 'New dungeon', 'Dungeon title']) assert.ok(publicPage.includes(label));
  assert.equal((publicPage.match(/aria-label="Marked completed">X/g) || []).length, 3);
  assert.equal((await post(`${profile}/achievements/progress`, { csrf: member.csrf, progress_form: '1', completed: `${dungeon}:0` }, member.cookie)).status, 400);
}

async function exerciseRanks(request, db) {
  const password = 'a secure password';
  async function get(url, cookie = '') { const r = await request(url, { headers: { cookie } }); return { status: r.status, text: await r.text() }; }
  async function post(url, values, cookie = '') { const r = await request(url, { method: 'POST', headers: { cookie, 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(values), redirect: 'manual' }); return { status: r.status, cookie: r.headers.get('set-cookie')?.split(';')[0] }; }
  async function register(username) {
    const user = await post('/register', { username, password });
    assert.equal(user.status, 303);
    user.csrf = (await get('/dashboard', user.cookie)).text.match(/name="csrf" value="([^"]+)"/)[1];
    user.id = db.prepare('SELECT id FROM users WHERE username=?').get(username).id;
    return user;
  }
  const owner = await register('rank_owner'), full = await register('rank_full'), web = await register('rank_web'), senior = await register('rank_senior'), member = await register('rank_member'), regular = await register('rank_regular');
  const now = new Date().toISOString();
  db.prepare("INSERT INTO staff_access (user_id,rank,updated_at) VALUES (?,'owner',?)").run(owner.id, now);
  const change = (actor, target, rank, extra = {}) => post('/admin/access', { csrf: actor.csrf, password, user_id: target.id, rank, ...extra }, actor.cookie);
  assert.equal((await change(owner, full, 'administrator', { manage_users: '1', review_reports: '1' })).status, 200);
  assert.equal((await change(full, web, 'web_admin', { manage_users: '1' })).status, 200);
  assert.equal((await change(web, senior, 'senior_moderator')).status, 200);
  assert.equal((await change(web, full, 'member')).status, 403);
  assert.equal((await change(web, member, 'web_admin')).status, 403);
  assert.equal((await change(web, member, 'steward', { manage_users: '1' })).status, 400);
  assert.equal((await change(web, member, 'steward')).status, 200);
  assert.equal((await get('/admin', web.cookie)).status, 200);
  const filtered = (await get('/admin?rank=web_admin&rank=senior_moderator', owner.cookie)).text;
  assert.match(filtered, /rank_web/); assert.match(filtered, /rank_senior/);
  assert.doesNotMatch(filtered, /<h2>rank_full<\/h2>|<h2>rank_member<\/h2>/);
  assert.equal((await get('/admin?rank=unknown', owner.cookie)).status, 400);
  for (const [user, name] of [[full, 'Staff character'], [member, 'Steward character'], [regular, 'Regular character']]) {
    db.prepare("INSERT INTO characters (id,owner_id,name,account_name,platform,region,alliance,class,race,is_public,updated) VALUES (?,?,?,'@test','PC/Mac','NA','Aldmeri Dominion','Arcanist','Khajiit',1,?)").run(randomUUID(), user.id, name, now);
  }
  assert.doesNotMatch((await get('/characters', senior.cookie)).text, /Staff character|Steward character/);
  assert.doesNotMatch((await get('/characters')).text, /Staff character|Steward character/);
  assert.match((await get('/characters', senior.cookie)).text, /Regular character/);
  assert.match((await get('/characters', web.cookie)).text, /Staff character/);
  assert.match((await get('/characters', web.cookie)).text, /Steward character/);
}

async function exerciseBans(request, db, pages) {
  const password = 'a secure password', adminIp = '198.51.100.10';
  async function get(url, cookie = '', ip = adminIp) {
    const r = await request(url, { headers: { cookie, 'cf-connecting-ip': ip, 'x-forwarded-for': ip } });
    return { status: r.status, text: await r.text() };
  }
  async function post(url, values, cookie = '', ip = adminIp) {
    const r = await request(url, { method: 'POST', headers: { cookie, 'content-type': 'application/x-www-form-urlencoded', 'cf-connecting-ip': ip }, body: new URLSearchParams(values), redirect: 'manual' });
    return { status: r.status, cookie: r.headers.get('set-cookie')?.split(';')[0] };
  }
  async function register(username) {
    const user = await post('/register', { username, password });
    assert.equal(user.status, 303);
    user.csrf = (await get('/dashboard', user.cookie)).text.match(/name="csrf" value="([^"]+)"/)[1];
    user.id = db.prepare('SELECT id FROM users WHERE username=?').get(username).id;
    return user;
  }
  const owner = await register('ban_owner'), admin = await register('ban_admin'), member = await register('ban_member');
  const now = new Date().toISOString();
  db.prepare("INSERT INTO staff_access (user_id,rank,updated_at) VALUES (?,'owner',?)").run(owner.id, now);
  db.prepare("INSERT INTO staff_access (user_id,rank,manage_users,updated_at) VALUES (?,'administrator',1,?)").run(admin.id, now);
  const characterId = randomUUID();
  db.prepare("INSERT INTO characters (id,owner_id,name,account_name,platform,region,alliance,class,race,is_public,updated) VALUES (?,?,'Banned hero','@hero','PC/Mac','NA','Aldmeri Dominion','Arcanist','Khajiit',1,?)").run(characterId, member.id, now);
  const recoveryCode = 'a'.repeat(64), recoveryPassword = 'another secure password';
  db.prepare('INSERT INTO recovery_codes (user_id,token_hash,created) VALUES (?,?,?)').run(member.id, createHash('sha256').update(recoveryCode).digest('hex'), now);
  const ban = (actor, target, active, extra = {}) => post('/admin/ban', { csrf: actor.csrf, password, user_id: target.id, active: String(active), reason: 'Policy', ...extra }, actor.cookie);
  assert.equal((await ban(member, owner, 1)).status, 404);
  assert.equal((await ban(admin, owner, 1)).status, 403);
  assert.equal((await ban(owner, owner, 1)).status, 403);
  assert.equal((await ban(admin, member, 1, { csrf: 'wrong' })).status, 403);
  assert.equal((await ban(admin, member, 1, { password: 'wrong password' })).status, 400);
  assert.equal((await ban(admin, member, 1)).status, 303);
  assert.equal((await get('/dashboard', member.cookie)).status, 404);
  assert.equal((await post('/login', { username: 'ban_member', password })).status, 400);
  assert.equal((await post('/recover', { username: 'ban_member', code: recoveryCode, password: recoveryPassword })).status, 200);
  assert.equal((await post('/login', { username: 'ban_member', password: recoveryPassword })).status, 400);
  assert.doesNotMatch((await get('/characters')).text, /Banned hero/);
  assert.match((await get('/characters', admin.cookie)).text, /Banned hero/);
  assert.match((await get('/admin?banned=1', owner.cookie)).text, /ban_member/);
  assert.equal((await ban(admin, member, 0)).status, 303);
  assert.equal((await get('/dashboard', member.cookie)).status, 404);
  assert.equal((await post('/login', { username: 'ban_member', password: recoveryPassword })).status, 303);
  assert.equal(db.prepare("SELECT count(*) AS n FROM ban_audit WHERE kind='account'").get().n, 2);
  assert.equal((await get('/admin/ip-bans', admin.cookie)).status, 404);
  const ipAction = (active, address, extra = {}) => post('/admin/ip-bans', { csrf: owner.csrf, password, reason: 'Policy', active: String(active), address, ...extra }, owner.cookie);
  assert.equal((await ipAction(1, pages ? adminIp : '127.0.0.1')).status, 400);
  assert.equal((await ipAction(1, '999.1.1.1')).status, 400);
  assert.equal((await ipAction(1, '203.0.113.42')).status, 303);
  assert.equal((await get('/', '', '203.0.113.42')).status, pages ? 403 : 200);
  assert.equal((await ipAction(0, '203.0.113.42')).status, 303);
  assert.equal((await get('/', '', '203.0.113.42')).status, 200);
  assert.equal((await ipAction(1, '2001:0db8::1')).status, 303);
  assert.equal((await get('/', '', '2001:db8:0:0::1')).status, pages ? 403 : 200);
  assert.equal((await ipAction(0, '2001:db8::1')).status, 303);
  assert.equal(db.prepare("SELECT count(*) AS n FROM ban_audit WHERE kind='ip'").get().n, 4);
}

test('moderation migration preserves existing staff and reports without granting enforcement', () => {
  const db = new DatabaseSync(':memory:');
  try {
    for (const file of fs.readdirSync(path.join(__dirname, 'migrations')).filter(f => f.endsWith('.sql') && f < '0016').sort()) {
      db.exec(fs.readFileSync(path.join(__dirname, 'migrations', file), 'utf8'));
    }
    db.exec("INSERT INTO users (id, username, password_hash) VALUES ('owner','owner','x'),('mod','mod','x'),('reporter','reporter','x');");
    db.exec("INSERT INTO staff_access (user_id, rank, review_reports, updated_at) VALUES ('mod','moderator',1,'now');");
    db.exec("INSERT INTO content_reports (id, reporter_id, subject_id, content_type, content_id, title, snapshot, reason, created) VALUES ('r','reporter','owner','character','c','title','snapshot','reason','now');");
    db.exec(fs.readFileSync(path.join(__dirname, 'migrations', '0016_content_moderation.sql'), 'utf8'));
    assert.deepEqual({ ...db.prepare("SELECT rank, review_reports, moderate_content FROM staff_access WHERE user_id='mod'").get() }, { rank: 'moderator', review_reports: 1, moderate_content: 0 });
    assert.equal(db.prepare("SELECT snapshot FROM content_reports WHERE id='r'").get().snapshot, 'snapshot');
    assert.throws(() => db.prepare("UPDATE staff_access SET review_reports=0, moderate_content=1 WHERE user_id='mod'").run(), /invalid_content_permission/);
  } finally { db.close(); }
});

test('rank migration preserves grants, audit history and owner protections', () => {
  const db = new DatabaseSync(':memory:');
  try {
    for (const file of fs.readdirSync(path.join(__dirname, 'migrations')).filter(f => f.endsWith('.sql') && f < '0021').sort()) db.exec(fs.readFileSync(path.join(__dirname, 'migrations', file), 'utf8'));
    db.exec("INSERT INTO users (id,username,password_hash) VALUES ('owner','owner','x'),('admin','admin','x');");
    db.exec("INSERT INTO staff_access (user_id,rank,manage_users,review_reports,moderate_content,updated_at) VALUES ('owner','owner',1,1,1,'now'),('admin','administrator',1,1,0,'now');");
    db.exec("UPDATE staff_access SET updated_by='owner',updated_at='later' WHERE user_id='admin';");
    db.exec(fs.readFileSync(path.join(__dirname, 'migrations', '0021_staff_ranks.sql'), 'utf8'));
    assert.deepEqual({ ...db.prepare("SELECT rank,manage_users,review_reports,moderate_content FROM staff_access WHERE user_id='admin'").get() }, { rank: 'administrator', manage_users: 1, review_reports: 1, moderate_content: 0 });
    assert.equal(db.prepare("SELECT rank FROM staff_access WHERE user_id='owner'").get().rank, 'owner');
    assert.equal(db.prepare('SELECT count(*) AS n FROM staff_audit').get().n, 1);
    db.exec("UPDATE staff_access SET rank='web_admin',updated_by='owner' WHERE user_id='admin'");
    assert.equal(db.prepare('SELECT count(*) AS n FROM staff_audit').get().n, 2);
    assert.throws(() => db.exec("UPDATE staff_access SET rank='steward' WHERE user_id='admin'"), /CHECK constraint failed/);
    assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(), []);
  } finally { db.close(); }
});

for (const [label, exercise] of [['administration', exerciseAdministration], ['moderation holds', exerciseModeration], ['featured listings', exerciseFeatured], ['achievement catalog', exerciseAchievementCatalog], ['rank hierarchy', exerciseRanks], ['bans', exerciseBans]]) test(`local ${label} enforces permission boundaries`, async t => {
  const db = openDatabase(':memory:');
  const server = http.createServer(createApp(db));
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => { server.close(); db.close(); });
  const origin = `http://127.0.0.1:${server.address().port}`;
  await exercise((url, options) => fetch(origin + url, options), db);
});

for (const [label, exercise] of [['administration', exerciseAdministration], ['moderation holds', exerciseModeration], ['featured listings', exerciseFeatured], ['achievement catalog', exerciseAchievementCatalog], ['rank hierarchy', exerciseRanks], ['bans', exerciseBans]]) test(`Pages ${label} enforces permission boundaries`, async t => {
  const db = new DatabaseSync(':memory:');
  for (const migration of fs.readdirSync(path.join(__dirname, 'migrations')).filter(f => f.endsWith('.sql')).sort()) db.exec(fs.readFileSync(path.join(__dirname, 'migrations', migration), 'utf8'));
  t.after(() => db.close());
  const env = {
    DB: {
      prepare(sql) {
        return {
          async first() { return db.prepare(sql).get() || null; },
          bind(...args) {
            return {
              async first() { return db.prepare(sql).get(...args) || null; },
              async all() { return { results: db.prepare(sql).all(...args) }; },
              async run() { return { meta: db.prepare(sql).run(...args) }; }
            };
          }
        };
      },
      async batch(statements) {
        db.exec('BEGIN');
        try {
          const results = [];
          for (const statement of statements) results.push(await statement.run());
          db.exec('COMMIT');
          return results;
        } catch (error) { db.exec('ROLLBACK'); throw error; }
      }
    }
  };
  const source = fs.readFileSync(path.join(__dirname, 'dist', '_worker.js'), 'utf8');
  const worker = (await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`)).default;
  await exercise((url, options) => worker.fetch(new Request(`https://example.test${url}`, options), env), db, true);
});

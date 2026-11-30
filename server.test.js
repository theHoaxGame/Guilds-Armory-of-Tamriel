'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { openDatabase, createApp, setCounts, hashPassword, verifyPassword } = require('./server');

test('password hashes are salted and verified', () => {
  const hash = hashPassword('a long password');
  assert.notEqual(hash, hashPassword('a long password'));
  assert.equal(verifyPassword('a long password', hash), true);
  assert.equal(verifyPassword('wrong', hash), false);
});

test('set counts use shared slots and only the active bar', () => {
  const items = [
    { slot: 'Head', set_name: 'Alpha', two_handed: 0 },
    { slot: 'Front main hand', set_name: 'Alpha', two_handed: 1 },
    { slot: 'Back main hand', set_name: 'Beta', two_handed: 0 },
    { slot: 'Back off hand', set_name: 'Beta', two_handed: 0 }
  ];
  assert.deepEqual(setCounts(items, 'Front'), [['Alpha', 3]]);
  assert.deepEqual(setCounts(items, 'Back'), [['Alpha', 1], ['Beta', 2]]);
});

test('community guidelines are public and linked', async t => {
  const db = openDatabase(':memory:');
  const server = http.createServer(createApp(db));
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => { server.close(); db.close(); });
  const origin = `http://127.0.0.1:${server.address().port}`;
  const response = await fetch(origin + '/guidelines');
  assert.equal(response.status, 200);
  const body = await response.text();
  assert.match(body, /Community Guidelines, Code of Conduct &amp; Disclaimers/);
  assert.match(body, /12\. Platform and Interaction Disclaimer/);
  assert.match(body, /href="\/guidelines">Community guidelines<\/a>/);
});

test('beta privacy notice is public and linked', async t => {
  const db = openDatabase(':memory:');
  const server = http.createServer(createApp(db));
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => { server.close(); db.close(); });
  const origin = `http://127.0.0.1:${server.address().port}`;
  const page = await fetch(origin + '/privacy');
  assert.equal(page.status, 200);
  const body = await page.text();
  assert.match(body, /not end-to-end encrypted/);
  assert.match(body, /point-in-time recovery/);
  assert.match(body, /href="\/privacy">Privacy notice<\/a>/);
});

test('unverified art is not served and credits are public', async t => {
  const db = openDatabase(':memory:');
  const server = http.createServer(createApp(db));
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => { server.close(); db.close(); });
  const origin = `http://127.0.0.1:${server.address().port}`;
  const credits = await fetch(origin + '/art-credits');
  assert.equal(credits.status, 200);
  assert.match(await credits.text(), /Art and visual credits/);
  const keyArt = await fetch(origin + '/assets/eso/ESO_2025KeyArt.jpg');
  assert.equal(keyArt.status, 404);
  const communityArt = await fetch(origin + '/assets/eso/ESO_Community_Group.png');
  assert.equal(communityArt.status, 404);
  const originalArt = await fetch(origin + '/assets/original/realm.svg');
  assert.equal(originalArt.status, 200);
  assert.match(originalArt.headers.get('content-type'), /image\/svg\+xml/);
  assert.match(await originalArt.text(), /<svg/);
  assert.equal((await fetch(origin + '/assets/eso/SECRET.txt')).status, 404);
});

test('guild creation and public search work for guild owners', async t => {
  const db = openDatabase(':memory:');
  const server = http.createServer(createApp(db));
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => { server.close(); db.close(); });
  const origin = `http://127.0.0.1:${server.address().port}`;
  async function post(url, data, cookie = '') {
    return fetch(origin + url, { method: 'POST', headers: { cookie, origin, 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(data), redirect: 'manual' });
  }
  const account = await post('/register', { username: 'guildowner', password: 'a secure guild password' });
  const cookie = account.headers.get('set-cookie')?.split(';')[0];
  const dashboard = await fetch(origin + '/guild-dashboard', { headers: { cookie } });
  assert.equal(dashboard.status, 200);
  const guildPage = await fetch(origin + '/guilds/new', { headers: { cookie } });
  const token = (await guildPage.text()).match(/name="csrf" value="([^"]+)"/)[1];
  const created = await post('/guilds/new', {
    csrf: token, name: 'Test Fellowship', description: 'Community-created test guild',
    platform: 'PC/Mac', region: 'North America', alliance: 'Aldmeri Dominion',
    member_count: '42', activity: 'Active', recruitment: 'Open', language: 'English',
    beginner_friendly: '1', min_cp: '160', discord: 'https://discord.gg/example',
    website: 'https://example.org', accent: '#d8b77c', is_public: '1', focus: 'PvE'
  }, cookie);
  assert.equal(created.status, 303);
  const path = created.headers.get('location');
  assert.match(path, /^\/guilds\/[a-f0-9-]+$/);
  assert.equal((await fetch(origin + path)).status, 200);
  assert.match(await (await fetch(origin + '/guilds?q=Test&platform=PC%2FMac&region=North+America&focus=PvE&beginner=1')).text(), /Test Fellowship/);
});

test('health route reports database readiness', async t => {
  const db = openDatabase(':memory:');
  const server = http.createServer(createApp(db));
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => { server.close(); db.close(); });
  const origin = `http://127.0.0.1:${server.address().port}`;
  const response = await fetch(origin + '/health');
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { status: 'ok', database: 'ready' });
});

test('database records persist after reopening', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tamriel-armory-test-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'armory.sqlite');
  let db = openDatabase(file);
  db.prepare('INSERT INTO users (id, username, password_hash) VALUES (?, ?, ?)').run('id', 'persisted', 'hash');
  db.prepare('INSERT INTO guilds (id, owner_id, name, platform, region, alliance, updated) VALUES (?, ?, ?, ?, ?, ?, ?)').run('guild', 'id', 'Old guild', 'PC/Mac', 'NA', 'Aldmeri Dominion', '2026-01-01');
  db.exec('ALTER TABLE guilds DROP COLUMN house_name; ALTER TABLE guilds DROP COLUMN house_visit;');
  db.close();
  db = openDatabase(file);
  assert.equal(db.prepare('SELECT username FROM users WHERE id = ?').get('id').username, 'persisted');
  assert.deepEqual({ ...db.prepare('SELECT name, house_name, house_visit FROM guilds WHERE id = ?').get('guild') }, { name: 'Old guild', house_name: '', house_visit: '' });
  db.close();
});

test('legacy local report schema upgrades without losing reports', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tamriel-report-upgrade-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'armory.sqlite');
  let db = openDatabase(file);
  db.prepare('INSERT INTO users (id, username, password_hash) VALUES (?, ?, ?)').run('reporter', 'reporter', 'hash');
  db.prepare('INSERT INTO users (id, username, password_hash) VALUES (?, ?, ?)').run('subject', 'subject', 'hash');
  db.exec('DROP TABLE discord_communities; DROP TABLE content_reports;');
  db.exec(fs.readFileSync(path.join(__dirname, 'migrations', '0011_content_reports.sql'), 'utf8'));
  db.prepare("INSERT INTO content_reports (id, reporter_id, subject_id, content_type, content_id, title, snapshot, reason, created) VALUES (?, ?, ?, 'guild', ?, ?, ?, ?, ?)").run('report', 'reporter', 'subject', 'guild', 'Title', 'Snapshot', 'Reason', '2026-01-01');
  db.close();
  db = openDatabase(file);
  assert.equal(db.prepare('SELECT snapshot FROM content_reports WHERE id=?').get('report').snapshot, 'Snapshot');
  db.prepare("INSERT INTO content_reports (id, reporter_id, subject_id, content_type, content_id, title, snapshot, reason, created) VALUES (?, ?, ?, 'discord', ?, ?, ?, ?, ?)").run('new-report', 'reporter', 'subject', 'community', 'Title', 'Invite', 'Reason', '2026-01-01');
  db.close();
});

test('accounts, privacy, search, equipment and builds work across requests', async t => {
  const db = openDatabase(':memory:');
  const server = http.createServer(createApp(db));
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => { server.close(); db.close(); });
  const origin = `http://127.0.0.1:${server.address().port}`;
  async function get(url, cookie = '') {
    const r = await fetch(origin + url, { headers: { cookie }, redirect: 'manual' });
    return { status: r.status, body: await r.text(), location: r.headers.get('location') };
  }
  async function post(url, data, cookie = '', customOrigin = origin) {
    const r = await fetch(origin + url, { method: 'POST', headers: { cookie, origin: customOrigin, 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(data), redirect: 'manual' });
    return { status: r.status, body: await r.text(), location: r.headers.get('location'), cookie: r.headers.get('set-cookie')?.split(';')[0] };
  }
  const csrf = body => body.match(/name="csrf" value="([^"]+)"/)[1];
  assert.equal((await post('/register', { username: 'owner', password: 'a secure password' }, '', 'https://evil.example')).status, 403);
  const account = await post('/register', { username: 'owner', password: 'a secure password' });
  assert.equal(account.status, 303);
  const ownerCookie = account.cookie;
  const token = csrf((await get('/dashboard', ownerCookie)).body);
  const characterData = { csrf: token, name: '<Test Hero>', account_name: '@owner', platform: 'PC/Mac', region: 'NA', alliance: 'Aldmeri Dominion', class: 'Arcanist', race: 'Khajiit' };
  assert.equal((await post('/characters/new', { ...characterData, csrf: 'wrong' }, ownerCookie)).status, 403);
  const created = await post('/characters/new', characterData, ownerCookie);
  assert.equal(created.status, 303);
  const profile = created.location;
  assert.equal((await get(profile)).status, 404);
  assert.equal((await get('/characters?q=Test')).body.includes('Test Hero'), false);
  const ownProfile = await get(profile, ownerCookie);
  assert.match(ownProfile.body, /&lt;Test Hero&gt;/);
  assert.doesNotMatch(ownProfile.body, /<Test Hero>/);
  const other = await post('/register', { username: 'other', password: 'another safe password' });
  assert.equal((await get(profile, other.cookie)).status, 404);
  const otherToken = csrf((await get('/dashboard', other.cookie)).body);
  assert.equal((await post(profile + '/edit', { ...characterData, csrf: otherToken, is_public: '1' }, other.cookie)).status, 404);
  const build = await post(profile + '/builds/new', { csrf: token, name: 'My build', skills: 'Front: skill', notes: '<script>bad</script>' }, ownerCookie);
  assert.equal(build.status, 303);
  assert.equal((await get(build.location)).status, 404);
  const item = { csrf: token, slot: 'Front main hand', name: 'A staff', set_name: 'Set A', two_handed: '1' };
  assert.equal((await post(profile + '/equipment', item, ownerCookie)).status, 303);
  assert.equal((await post(profile + '/equipment', { csrf: token, slot: 'Front off hand', name: 'Shield' }, ownerCookie)).status, 400);
  assert.equal((await post(build.location + '/equipment', { ...item, name: 'Build staff' }, ownerCookie)).status, 303);
  assert.match((await get(build.location, ownerCookie)).body, /Build staff/);
  assert.doesNotMatch((await get(profile, ownerCookie)).body, /Build staff/);
  assert.equal((await post(profile + '/edit', { ...characterData, is_public: '1' }, ownerCookie)).status, 303);
  const publicProfile = await get(profile);
  assert.equal(publicProfile.status, 200);
  assert.match(publicProfile.body, /Set A/);
  assert.match((await get('/characters?q=owner&platform=PC%2FMac&region=NA')).body, /Test Hero/);
  assert.doesNotMatch((await get('/characters?q=owner&region=EU')).body, /Test Hero/);
  const publicBuild = await get(build.location);
  assert.equal(publicBuild.status, 200);
  assert.match(publicBuild.body, /&lt;script&gt;bad&lt;\/script&gt;/);
  assert.equal((await post(profile + '/edit', characterData, ownerCookie)).status, 303);
  assert.equal((await get(build.location)).status, 404);
  assert.equal((await post(build.location + '/delete', { csrf: token }, ownerCookie)).status, 303);
  assert.equal((await get(build.location, ownerCookie)).status, 404);
  assert.equal((await post(profile + '/delete', { csrf: token }, ownerCookie)).status, 303);
  assert.equal((await get(profile, ownerCookie)).status, 404);
  assert.equal((await post('/logout', { csrf: token }, ownerCookie)).status, 303);
  assert.equal((await get('/dashboard', ownerCookie)).status, 404);
});

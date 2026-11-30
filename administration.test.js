'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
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

test('local administration enforces rank and permission boundaries', async t => {
  const db = openDatabase(':memory:');
  const server = http.createServer(createApp(db));
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => { server.close(); db.close(); });
  const origin = `http://127.0.0.1:${server.address().port}`;
  await exerciseAdministration((url, options) => fetch(origin + url, options), db);
});

test('Pages administration enforces rank and permission boundaries', async t => {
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
  await exerciseAdministration((url, options) => worker.fetch(new Request(`https://example.test${url}`, options), env), db);
});

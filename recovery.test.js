'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { openDatabase, createApp } = require('./server');

async function exerciseRecovery(request, db) {
  async function get(url, cookie = '') {
    const r = await request(url, { headers: { cookie } });
    return { status: r.status, text: await r.text() };
  }
  async function post(url, values, cookie = '') {
    const r = await request(url, {
      method: 'POST', headers: { cookie, 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams(values), redirect: 'manual'
    });
    return { status: r.status, text: await r.text(), cookie: r.headers.get('set-cookie')?.split(';')[0] };
  }
  const username = 'recovery_test', password = 'original strong password', nextPassword = 'replacement strong password';
  const account = await post('/register', { username, password });
  assert.equal(account.status, 303);
  const dashboard = await get('/dashboard', account.cookie);
  const csrf = dashboard.text.match(/name="csrf" value="([^"]+)"/)[1];
  assert.equal((await post('/account/recovery', { csrf: 'bad', password }, account.cookie)).status, 403);
  assert.equal((await post('/account/recovery', { csrf, password: 'wrong password' }, account.cookie)).status, 400);
  const first = await post('/account/recovery', { csrf, password }, account.cookie);
  assert.equal(first.status, 200);
  const oldCode = first.text.match(/<code>([a-f0-9]{64})<\/code>/)[1];
  assert.notEqual(db.prepare('SELECT token_hash FROM recovery_codes').get().token_hash, oldCode);
  const second = await post('/account/recovery', { csrf, password }, account.cookie);
  const code = second.text.match(/<code>([a-f0-9]{64})<\/code>/)[1];
  assert.notEqual(code, oldCode);
  assert.doesNotMatch((await get('/account/recovery', account.cookie)).text, new RegExp(code));
  assert.equal((await post('/recover', { username, code: oldCode, password: nextPassword })).status, 400);
  assert.equal((await post('/recover', { username: 'not_this_account', code, password: nextPassword })).status, 400);
  assert.equal((await post('/recover', { username, code, password: 'short' })).status, 400);
  const anotherSession = await post('/login', { username, password });
  assert.equal(anotherSession.status, 303);
  assert.equal((await post('/recover', { username, code, password: nextPassword })).status, 200);
  assert.equal((await get('/account/recovery', account.cookie)).status, 401);
  assert.equal((await get('/account/recovery', anotherSession.cookie)).status, 401);
  assert.equal((await post('/recover', { username, code, password })).status, 400);
  assert.equal((await post('/login', { username, password })).status, 400);
  assert.equal((await post('/login', { username, password: nextPassword })).status, 303);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM recovery_codes').get().n, 0);
}

test('local recovery codes are single-use and revoke sessions', async t => {
  const db = openDatabase(':memory:');
  const server = http.createServer(createApp(db));
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => { server.close(); db.close(); });
  const origin = `http://127.0.0.1:${server.address().port}`;
  await exerciseRecovery((url, options) => fetch(origin + url, options), db);
});

test('Pages recovery codes are single-use and revoke sessions', async t => {
  const db = new DatabaseSync(':memory:');
  for (const migration of fs.readdirSync(path.join(__dirname, 'migrations')).filter(f => f.endsWith('.sql')).sort()) {
    db.exec(fs.readFileSync(path.join(__dirname, 'migrations', migration), 'utf8'));
  }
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
  await exerciseRecovery((url, options) => worker.fetch(new Request(`https://example.test${url}`, options), env), db);
});

'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');
const { openDatabase, createApp } = require('./server');

const key = 'a1'.repeat(32);
function decodeBase32(value) {
  let bits = 0, buffer = 0;
  const bytes = [];
  for (const char of value) {
    buffer = (buffer << 5) | 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'.indexOf(char);
    bits += 5;
    if (bits >= 8) { bits -= 8; bytes.push((buffer >>> bits) & 255); }
  }
  return Buffer.from(bytes);
}
function code(secret, offset = 0) {
  const counter = Math.floor(Date.now() / 30000) + offset;
  const buffer = Buffer.alloc(8);
  buffer.writeBigUInt64BE(BigInt(counter));
  const digest = crypto.createHmac('sha1', secret).update(buffer).digest();
  const index = digest[digest.length - 1] & 15;
  return String((digest.readUInt32BE(index) & 0x7fffffff) % 1000000).padStart(6, '0');
}
assert.equal(codeAtRfcVector(), '287082');
function codeAtRfcVector() {
  const counter = Buffer.alloc(8); counter.writeBigUInt64BE(1n);
  const digest = crypto.createHmac('sha1', '12345678901234567890').update(counter).digest();
  const index = digest[digest.length - 1] & 15;
  return String((digest.readUInt32BE(index) & 0x7fffffff) % 1000000).padStart(6, '0');
}
async function exercise(request, db) {
  async function get(url, cookie = '') {
    const r = await request(url, { headers: { cookie } });
    return { status: r.status, text: await r.text() };
  }
  async function post(url, values, cookie = '') {
    const r = await request(url, { method: 'POST', headers: { cookie, 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(values), redirect: 'manual' });
    return { status: r.status, text: await r.text(), cookie: r.headers.get('set-cookie')?.split(';')[0] };
  }
  const username = 'two_factor_test', password = 'a secure password';
  const account = await post('/register', { username, password });
  assert.equal(account.status, 303);
  const csrf = (await get('/dashboard', account.cookie)).text.match(/name="csrf" value="([^"]+)"/)[1];
  const second = await post('/login', { username, password });
  const secondCsrf = (await get('/dashboard', second.cookie)).text.match(/name="csrf" value="([^"]+)"/)[1];
  assert.equal((await post('/account/two-factor/setup', { csrf, password }, account.cookie)).status, 400);
  const recovery = await post('/account/recovery', { csrf, password }, account.cookie);
  const recoveryCode = recovery.text.match(/<code>([a-f0-9]{64})<\/code>/)[1];
  const setup = await post('/account/two-factor/setup', { csrf, password }, account.cookie);
  assert.equal(setup.status, 200);
  const seed = setup.text.match(/Key: <code>([A-Z2-7]+)<\/code>/)[1];
  const secret = decodeBase32(seed);
  const stored = db.prepare('SELECT secret,enabled FROM user_two_factor').get();
  assert.notEqual(stored.secret, seed);
  assert.ok(!stored.secret.includes(secret.toString('hex')));
  assert.equal(stored.enabled, 0);
  assert.equal((await post('/account/two-factor/confirm', { csrf: secondCsrf, code: code(secret) }, second.cookie)).status, 400);
  assert.equal((await post('/account/two-factor/confirm', { csrf, code: '00000x' }, account.cookie)).status, 400);
  assert.equal((await post('/account/two-factor/confirm', { csrf, code: code(secret, -1) }, account.cookie)).status, 200);
  assert.equal((await get('/account/two-factor', second.cookie)).status, 401);
  assert.equal((await post('/login', { username, password })).status, 400);
  assert.equal((await post('/login', { username, password, code: code(secret, -1) })).status, 400);
  const login = await post('/login', { username, password, code: code(secret) });
  assert.equal(login.status, 303);
  assert.equal((await post('/login', { username, password, code: code(secret) })).status, 400);
  assert.equal((await post('/account/recovery', { csrf, password }, account.cookie)).status, 400);
  assert.equal((await post('/account/two-factor/disable', { csrf, password, code: code(secret, 1) }, account.cookie)).status, 200);
  assert.equal((await get('/account/two-factor', login.cookie)).status, 401);
  assert.equal((await post('/login', { username, password })).status, 303);

  const setupAgain = await post('/account/two-factor/setup', { csrf, password }, account.cookie);
  const secretAgain = decodeBase32(setupAgain.text.match(/Key: <code>([A-Z2-7]+)<\/code>/)[1]);
  assert.equal((await post('/account/two-factor/confirm', { csrf, code: code(secretAgain) }, account.cookie)).status, 200);
  assert.equal((await post('/recover', { username, password: 'a replacement password', code: recoveryCode })).status, 200);
  assert.equal(db.prepare('SELECT count(*) AS n FROM user_two_factor').get().n, 0);
  assert.equal((await get('/account/two-factor', account.cookie)).status, 401);
  assert.equal((await post('/login', { username, password: 'a replacement password' })).status, 303);
}

async function exerciseConcurrent(request, db) {
  async function get(url, cookie) {
    const r = await request(url, { headers: { cookie } });
    return { status: r.status, text: await r.text() };
  }
  async function post(url, values, cookie = '') {
    const r = await request(url, { method: 'POST', headers: { cookie, 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(values), redirect: 'manual' });
    return { status: r.status, text: await r.text(), cookie: r.headers.get('set-cookie')?.split(';')[0] };
  }
  const username = 'two_factor_limit', password = 'a secure password';
  const user = await post('/register', { username, password });
  const csrf = (await get('/dashboard', user.cookie)).text.match(/name="csrf" value="([^"]+)"/)[1];
  assert.equal((await post('/account/recovery', { csrf, password }, user.cookie)).status, 200);
  const setup = await post('/account/two-factor/setup', { csrf, password }, user.cookie);
  const secret = decodeBase32(setup.text.match(/Key: <code>([A-Z2-7]+)<\/code>/)[1]);
  assert.equal((await post('/account/two-factor/confirm', { csrf, code: code(secret, -1) }, user.cookie)).status, 200);
  const attempts = await Promise.all([
    post('/login', { username, password, code: code(secret) }),
    post('/login', { username, password, code: code(secret) })
  ]);
  assert.deepEqual(attempts.map(a => a.status).sort(), [303, 400]);
  db.prepare('DELETE FROM two_factor_attempts').run();
  for (let i = 0; i < 6; i++) assert.equal((await post('/login', { username, password, code: 'invalid' })).status, 400);
  assert.equal((await post('/login', { username, password, code: code(secret, 1) })).status, 400);
  db.prepare('UPDATE two_factor_attempts SET window=window-1').run();
  assert.equal((await post('/login', { username, password, code: code(secret, 1) })).status, 303);
}

async function exerciseMissingKey(request, db) {
  const password = 'a secure password';
  async function post(url, values, cookie = '') {
    const r = await request(url, { method: 'POST', headers: { cookie, 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(values), redirect: 'manual' });
    return { status: r.status, cookie: r.headers.get('set-cookie')?.split(';')[0] };
  }
  const user = await post('/register', { username: 'no_key_user', password });
  const page = await request('/dashboard', { headers: { cookie: user.cookie } });
  const csrf = (await page.text()).match(/name="csrf" value="([^"]+)"/)[1];
  assert.equal((await post('/account/two-factor/setup', { csrf, password }, user.cookie)).status, 503);
  assert.equal(db.prepare('SELECT count(*) AS n FROM user_two_factor').get().n, 0);
}

for (const [label, exerciseCase, configured] of [['authenticator lifecycle', exercise, true], ['authenticator replay and throttling', exerciseConcurrent, true], ['unconfigured key', exerciseMissingKey, false]]) test(`local ${label}`, async t => {
  const db = openDatabase(':memory:');
  const server = http.createServer(createApp(db, { twoFactorKey: configured ? key : undefined }));
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => { server.close(); db.close(); });
  const origin = `http://127.0.0.1:${server.address().port}`;
  await exerciseCase((url, options) => fetch(origin + url, options), db);
});

for (const [label, exerciseCase, configured] of [['authenticator lifecycle', exercise, true], ['authenticator replay and throttling', exerciseConcurrent, true], ['unconfigured key', exerciseMissingKey, false]]) test(`Pages ${label}`, async t => {
  const db = new DatabaseSync(':memory:');
  for (const file of fs.readdirSync(path.join(__dirname, 'migrations')).filter(f => f.endsWith('.sql')).sort()) db.exec(fs.readFileSync(path.join(__dirname, 'migrations', file), 'utf8'));
  t.after(() => db.close());
  const env = {
    TWO_FACTOR_KEY: configured ? key : undefined,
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
  await exerciseCase((url, options) => worker.fetch(new Request(`https://example.test${url}`, options), env), db);
});

// Configuration, database set-up, limits and the behaviour of the app as a whole.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'fs';
process.env.AUTH_RATE_LIMIT = '5';
const { api, db } = await import('./helpers.js');
const { loadConfig } = await import('../config.js');

const live = {
  VERCEL_ENV: 'production',
  JWT_SECRET: 'x7Gk2mQ9vL4pR8sT1wZ5yB3nC6dF0hJa',
  TURSO_DATABASE_URL: 'libsql://velocity.turso.io',
  TURSO_AUTH_TOKEN: 'token',
  VERCEL_PROJECT_PRODUCTION_URL: 'velocity.example.test',
};

test('production refuses missing, short and public secrets', () => {
  assert.ok(loadConfig(live));
  const example = readFileSync(new URL('../.env.example', import.meta.url), 'utf8').match(/^JWT_SECRET=(.*)$/m)[1];
  for (const JWT_SECRET of ['', 'short', 'velocity-dev-secret-change-in-prod', example])
    assert.throws(() => loadConfig({ ...live, JWT_SECRET }), /JWT_SECRET/);
  assert.throws(() => loadConfig({ ...live, TURSO_DATABASE_URL: '' }), /TURSO_DATABASE_URL/);
  assert.throws(() => loadConfig({ ...live, TURSO_DATABASE_URL: 'file:velocity.db' }), /remote/);
  assert.throws(() => loadConfig({ ...live, TURSO_AUTH_TOKEN: '' }), /TURSO_AUTH_TOKEN/);
});

test('error messages about settings never contain their values', () => {
  try { loadConfig({ ...live, JWT_SECRET: 'my-short-secret', TURSO_AUTH_TOKEN: '' }); assert.fail(); }
  catch (e) { assert.ok(!e.message.includes('my-short-secret')); }
});

test('optional services switch themselves off', () => {
  const c = loadConfig({ ...live, DISCORD_CLIENT_ID: 'DISCORD_CLIENT_ID_GOES_HERE', DISCORD_CLIENT_SECRET: 'x', BOT_API_URL: 'http://bot', BOT_API_SECRET: 'velocity-bot-secret' });
  assert.deepEqual([c.discord, c.bot], [null, null]);
  const on = loadConfig({ ...live, DISCORD_CLIENT_ID: '1', DISCORD_CLIENT_SECRET: 'x' });
  assert.equal(on.discord.redirectUri, 'https://velocity.example.test/auth/discord');
});

test('migrations run once and leave the data alone', async () => {
  await db.run("INSERT INTO users (id, username) VALUES ('keep','keep')");
  assert.deepEqual(await db.migrate(), []);
  assert.equal((await db.query("SELECT 1 FROM users WHERE id='keep'")).length, 1);
});

test('foreign keys are enforced', async () => {
  await assert.rejects(db.run("INSERT INTO sessions (id, user_id) VALUES ('x','nobody')"), /FOREIGN KEY/);
});

test('unknown addresses answer with JSON and no technical details', async () => {
  const r = await api('GET', '/api/nothing/here');
  assert.deepEqual([r.status, r.data], [404, { error: 'Not found' }]);
  assert.equal(r.headers.get('x-powered-by'), null);
  assert.equal(r.headers.get('cache-control'), 'no-store');
  assert.deepEqual((await api('GET', '/api/users/%E0%A4%A/profile')).data, { error: 'Bad request' });
});

test('a same-origin request passes and other sites get no CORS access', async () => {
  const r = await api('GET', '/api/health', { headers: { Origin: 'https://elsewhere.test' } });
  assert.equal(r.status, 200);
  assert.equal(r.headers.get('access-control-allow-origin'), null);
});

test('sign-in attempts are limited through the database, without storing the IP', async () => {
  const attempt = () => api('POST', '/api/auth/login', { body: { email: 'a@b.co', password: 'guess' }, headers: { 'X-Forwarded-For': `10.0.0.${Math.floor(Math.random() * 250)}` } });
  const codes = [];
  for (let i = 0; i < 7; i++) codes.push((await attempt()).status);
  assert.deepEqual(codes, [401, 401, 401, 401, 401, 429, 429]);
  const rows = await db.query('SELECT * FROM rate_limits');
  assert.equal(rows.length, 1);
  assert.ok(!JSON.stringify(rows).includes('127.0.0.1'));
  await db.run('UPDATE rate_limits SET reset_at = 1');
  assert.equal((await attempt()).status, 401);
});

test('a database failure becomes a 503, not a crash', async () => {
  await db.run('ALTER TABLE teams RENAME TO teams_gone');
  const r = await api('GET', '/api/teams');
  await db.run('ALTER TABLE teams_gone RENAME TO teams');
  assert.equal(r.status, 503);
  assert.ok(!/teams|SQL/i.test(r.data.error));
  assert.equal((await api('GET', '/api/teams')).status, 200);
});

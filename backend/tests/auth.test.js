import { test } from 'node:test';
import assert from 'node:assert/strict';
import { api, db, person, PNG } from './helpers.js';

test('register, sign in, read the profile', async () => {
  const p = await person('alice');
  assert.equal(p.user.email, 'alice@example.test');
  assert.equal(p.user.password, undefined);
  const login = await api('POST', '/api/auth/login', { body: { email: 'ALICE@example.test', password: p.password } });
  assert.equal(login.status, 200);
  const me = await api('GET', '/api/auth/me', { token: login.data.token });
  assert.equal(me.data.user.username, 'alice');
  assert.equal(me.data.user.password, undefined);
});

test('wrong password and unknown email look the same', async () => {
  await person('bob');
  const wrong = await api('POST', '/api/auth/login', { body: { email: 'bob@example.test', password: 'nope nope' } });
  const unknown = await api('POST', '/api/auth/login', { body: { email: 'nobody@example.test', password: 'nope nope' } });
  assert.deepEqual([wrong.status, wrong.data], [unknown.status, unknown.data]);
  assert.equal(wrong.status, 401);
});

test('taken username and email are refused', async () => {
  await person('carol');
  const name = await api('POST', '/api/auth/register', { body: { username: 'Carol', email: 'c2@example.test', password: 'secret1' } });
  assert.deepEqual([name.status, name.data.error], [409, 'Username already taken']);
  const mail = await api('POST', '/api/auth/register', { body: { username: 'carol2', email: 'Carol@example.test', password: 'secret1' } });
  assert.deepEqual([mail.status, mail.data.error], [409, 'Email already registered']);
});

test('an email or Discord ID alone never gives a session', async () => {
  const victim = await person('victim');
  const before = await db.query('SELECT * FROM users ORDER BY id');
  for (const path of ['/api/auth/oauth', '/api/auth/oauth/discord', '/api/auth/link', '/api/users/login', '/api/users/register', '/api/users/oauth']) {
    const r = await api('POST', path, { token: victim.token, body: { provider: 'discord', provider_id: '999999999999999999', email: victim.email, username: 'x', password: 'secret1' } });
    assert.equal(r.status, 404, path);
    assert.equal(r.data.token, undefined, path);
  }
  assert.deepEqual(await db.query('SELECT * FROM users ORDER BY id'), before);
});

test('access and refresh tokens cannot stand in for each other', async () => {
  const p = await person();
  assert.equal((await api('GET', '/api/auth/me', { token: p.refreshToken })).status, 401);
  assert.equal((await api('POST', '/api/auth/refresh', { body: { refreshToken: p.token } })).status, 401);
  const renewed = await api('POST', '/api/auth/refresh', { body: { refreshToken: p.refreshToken } });
  assert.equal(renewed.status, 200);
  assert.equal((await api('GET', '/api/auth/me', { token: renewed.data.token })).status, 200);
});

test('unsigned and foreign tokens are refused', async () => {
  const p = await person();
  const part = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const none = `${part({ alg: 'none', typ: 'JWT' })}.${part({ id: p.user.id, username: 'x' })}.`;
  assert.equal((await api('GET', '/api/auth/me', { token: none })).status, 401);
  const { default: jwt } = await import('jsonwebtoken');
  const forged = jwt.sign({ id: p.user.id }, 'velocity-dev-secret-change-in-prod');
  assert.equal((await api('GET', '/api/auth/me', { token: forged })).status, 401);
  // The right key, but issued by the old version that never checked Discord accounts.
  const old = jwt.sign({ id: p.user.id, username: p.user.username }, process.env.JWT_SECRET, { expiresIn: '7d' });
  const oldRefresh = jwt.sign({ id: p.user.id, type: 'refresh' }, process.env.JWT_SECRET, { expiresIn: '30d' });
  assert.equal((await api('GET', '/api/auth/me', { token: old })).status, 401);
  assert.equal((await api('POST', '/api/auth/refresh', { body: { refreshToken: oldRefresh } })).status, 401);
});

test('malformed input is answered with 400 and the server stays up', async () => {
  const bad = [null, 5, true, {}, [], { a: 1 }, ''];
  for (const email of bad) assert.equal((await api('POST', '/api/auth/login', { body: { email, password: 'x' } })).status, 400);
  for (const password of bad) assert.equal((await api('POST', '/api/auth/register', { body: { username: 'zz', email: 'zz@example.test', password } })).status, 400);
  for (const raw of ['{bad', 'null', '[]', '"text"', '']) assert.equal((await api('POST', '/api/auth/login', { raw })).status, 400, raw);
  assert.equal((await api('POST', '/api/auth/login', { body: { email: 'a@b.co', password: 'x'.repeat(40_000) } })).status, 413);
  assert.equal((await api('GET', '/api/health')).status, 200);
});

test('profile changes are saved together or not at all', async () => {
  await person('taken');
  const p = await person();
  const clash = await api('PATCH', '/api/auth/me', { token: p.token, body: { bio: 'new bio', username: 'taken' } });
  assert.equal(clash.status, 409);
  assert.equal((await api('GET', '/api/auth/me', { token: p.token })).data.user.bio, '');
  const ok = await api('PATCH', '/api/auth/me', { token: p.token, body: { bio: 'new bio' } });
  assert.equal(ok.data.user.bio, 'new bio');
});

test('changing the password needs the current one', async () => {
  const p = await person();
  const change = (body) => api('PATCH', '/api/auth/me', { token: p.token, body });
  assert.equal((await change({ password: 'brand new' })).status, 400);
  assert.equal((await change({ password: 'brand new', currentPassword: 'wrong one' })).status, 403);
  assert.equal((await change({ password: 'brand new', currentPassword: p.password })).status, 200);
  assert.equal((await api('POST', '/api/auth/login', { body: { email: p.email, password: 'brand new' } })).status, 200);
});

test('photos are stored apart, and only real images are accepted', async () => {
  const p = await person();
  const put = (profile_image) => api('PATCH', '/api/auth/me', { token: p.token, body: { profile_image } });
  const saved = await put(PNG);
  const url = saved.data.user.profile_image;
  assert.match(url, new RegExp(`^/api/users/${p.user.id}/avatar\\?v=`));
  const image = await api('GET', url);
  assert.deepEqual([image.status, image.headers.get('content-type')], [200, 'image/png']);
  assert.ok(image.buffer.equals(Buffer.from(PNG.split(',')[1], 'base64')));
  assert.equal((await put(url)).data.user.profile_image, url, 'sending the same address back changes nothing');

  const svg = `data:image/svg+xml;base64,${Buffer.from('<svg onload="alert(1)"/>').toString('base64')}`;
  const fake = `data:image/png;base64,${Buffer.from('<script>alert(1)</script>').toString('base64')}`;
  const big = `data:image/png;base64,${Buffer.concat([Buffer.from(PNG.split(',')[1], 'base64'), Buffer.alloc(160 * 1024)]).toString('base64')}`;
  for (const value of [svg, fake, big, 'http://cdn.discordapp.com/a.png', 'https://evil.test/a.png', 'https://evilcdn.discordapp.com.evil.test/a', 'javascript:alert(1)', { a: 1 }, 7])
    assert.equal((await put(value)).status, 400, String(value).slice(0, 40));
  assert.equal((await put('https://cdn.discordapp.com/avatars/1/a.png')).status, 200);
  assert.equal((await put(null)).data.user.profile_image, null);
  assert.equal((await api('GET', url)).status, 404);
});

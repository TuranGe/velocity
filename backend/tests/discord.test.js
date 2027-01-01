import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { api, db, outside, person } from './helpers.js';

let nextId = 200000000000000000n;
const profile = (extra = {}) => ({ id: String(nextId++), username: 'dee', global_name: 'Dee', email: null, verified: true, avatar: null, ...extra });

function discordKnows(me, { codeOk = true } = {}) {
  outside.handler = (url) => {
    if (url.endsWith('/oauth2/token')) return codeOk ? Response.json({ access_token: 'discord-token' }) : new Response('{}', { status: 400 });
    if (url.endsWith('/users/@me')) return Response.json(me);
    throw new Error(`unexpected ${url}`);
  };
}

async function start(path = '/api/auth/discord/start', token) {
  const res = await api('POST', path, { token, body: {} });
  const setCookie = res.headers.get('set-cookie');
  return { ...res, setCookie, cookie: setCookie?.split(';')[0], state: res.data.url && new URL(res.data.url).searchParams.get('state') };
}
const complete = (flow, { token, cookie = flow.cookie, state = flow.state } = {}) =>
  api('POST', '/api/auth/discord/complete', { token, cookie, body: { code: 'code', state } });

beforeEach(() => { outside.calls.length = 0; });

test('start hands out a state and a protected cookie, never the secret', async () => {
  const flow = await start();
  const url = new URL(flow.data.url);
  assert.equal(url.origin + url.pathname, 'https://discord.com/oauth2/authorize');
  assert.equal(url.searchParams.get('redirect_uri'), 'http://localhost:5173/auth/discord');
  assert.ok(flow.state.length >= 43);
  assert.match(flow.setCookie, /HttpOnly/);
  assert.match(flow.setCookie, /SameSite=Lax/);
  assert.ok(!JSON.stringify(flow.data).includes('test-client-secret'));
  const stored = JSON.stringify(await db.query('SELECT * FROM oauth_states'));
  assert.ok(!stored.includes(flow.state), 'only a hash is stored');
});

test('first sign-in creates an account, the second one finds it again', async () => {
  const me = profile({ email: 'Dee@example.test', avatar: 'abc' });
  discordKnows(me);
  const first = await complete(await start());
  assert.equal(first.status, 200);
  assert.deepEqual([first.data.purpose, first.data.user.username, first.data.user.email, first.data.user.discord_id], ['login', 'dee', 'dee@example.test', me.id]);
  assert.equal(first.data.user.profile_image, `https://cdn.discordapp.com/avatars/${me.id}/abc.png`);
  const second = await complete(await start());
  assert.equal(second.data.user.id, first.data.user.id);
});

test('a state works once, in the browser that started it, and only for a while', async () => {
  discordKnows(profile());
  const flow = await start();
  assert.equal((await complete(flow, { cookie: null })).status, 400);
  assert.equal((await complete(flow, { cookie: (await start()).cookie })).status, 400);
  assert.equal((await complete(flow, { state: 'made-up' })).status, 400);
  assert.equal(outside.calls.length, 0, 'Discord is not asked before the state is checked');
  assert.equal((await complete(flow)).status, 200);
  assert.equal((await complete(flow)).status, 400);

  const late = await start();
  await db.run('UPDATE oauth_states SET expires_at = ?', [Date.now() - 1]);
  assert.equal((await complete(late)).status, 400);
});

test('a Discord email never opens an existing account', async () => {
  const victim = await person('mallorytarget');
  for (const verified of [true, false]) {
    discordKnows(profile({ email: victim.email, verified }));
    const r = await complete(await start());
    assert.notEqual(r.data.user?.id, victim.user.id);
    assert.equal(r.status, verified ? 409 : 200);
    if (!verified) assert.equal(r.data.user.email, null, 'an unconfirmed email is not stored');
  }
});

test('no session when Discord refuses the code or answers nonsense', async () => {
  discordKnows(profile(), { codeOk: false });
  assert.equal((await complete(await start())).status, 502);
  discordKnows({ id: { $ne: 1 } });
  assert.equal((await complete(await start())).status, 502);
  outside.handler = () => { throw new TypeError('offline'); };
  const r = await complete(await start());
  assert.deepEqual([r.status, r.data.token], [502, undefined]);
});

test('connecting Discord to an account', async () => {
  const p = await person();
  const other = await person();
  const me = profile();
  discordKnows(me);
  assert.equal((await api('POST', '/api/auth/discord/link/start', { body: {} })).status, 401);

  const stolen = await start('/api/auth/discord/link/start', p.token);
  assert.equal((await complete(stolen, { token: other.token })).status, 403);

  const linked = await complete(await start('/api/auth/discord/link/start', p.token), { token: p.token });
  assert.deepEqual([linked.status, linked.data.purpose, linked.data.user.id, linked.data.user.discord_id], [200, 'link', p.user.id, me.id]);
  assert.equal((await complete(await start())).data.user.id, p.user.id, 'and it signs in to that account');

  const taken = await complete(await start('/api/auth/discord/link/start', other.token), { token: other.token });
  assert.equal(taken.status, 409);
  const [row] = await db.query('SELECT discord_id FROM users WHERE id=?', [other.user.id]);
  assert.equal(row.discord_id, null);
});

test('names that are taken or have no usable letters still get an account', async () => {
  await person('sam');
  discordKnows(profile({ global_name: 'Sam' }));
  assert.match((await complete(await start())).data.user.username, /^sam_[0-9a-f]{4}$/);
  discordKnows(profile({ global_name: '日本語' }));
  assert.match((await complete(await start())).data.user.username, /^user_[0-9a-f]{4}$/);
});

test('presence is shown only for connected people, and survives a missing bot', async () => {
  const me = profile();
  discordKnows(me);
  await complete(await start());
  outside.calls.length = 0;

  const stranger = await api('GET', '/api/discord/presence/300000000000000000');
  assert.deepEqual([stranger.status, stranger.data, outside.calls.length], [200, { presence: null }, 0]);

  outside.handler = () => Response.json({ presence: { discord_status: 'online' } });
  assert.equal((await api('GET', `/api/discord/presence/${me.id}`)).data.presence.discord_status, 'online');
  assert.equal(outside.calls[0].options.headers['x-bot-secret'], 'test-bot-secret');

  outside.handler = () => { throw new TypeError('offline'); };
  assert.deepEqual((await api('GET', `/api/discord/presence/${me.id}`)).data, { presence: null });
  assert.equal((await api('GET', '/api/discord/presence/abc')).status, 400);
});

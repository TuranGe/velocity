// Every test file runs in its own process with its own throwaway database.
import { mkdtempSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { after } from 'node:test';

const dir = mkdtempSync(join(tmpdir(), 'velocity-test-'));
for (const name of ['VERCEL_ENV', 'NODE_ENV', 'TURSO_AUTH_TOKEN', 'APP_ORIGIN', 'DISCORD_REDIRECT']) delete process.env[name];
Object.assign(process.env, {
  TURSO_DATABASE_URL: `file:${join(dir, 'test.db').replace(/\\/g, '/')}`,
  JWT_SECRET: 'only-for-tests-0123456789-abcdefghij',
  AUTH_RATE_LIMIT: process.env.AUTH_RATE_LIMIT ?? '1000',
  DISCORD_CLIENT_ID: '100000000000000001',
  DISCORD_CLIENT_SECRET: 'test-client-secret',
  BOT_API_URL: 'http://bot.test',
  BOT_API_SECRET: 'test-bot-secret',
});

export const db = await import('../db.js');
await db.migrate();
const { default: app } = await import('../app.js');
const server = app.listen(0, '127.0.0.1');
await new Promise((r) => server.once('listening', r));
const base = `http://127.0.0.1:${server.address().port}`;

// Requests to Discord and the bot never leave this process.
const realFetch = globalThis.fetch;
export const outside = { calls: [], handler: () => new Response('{}', { status: 500 }) };
globalThis.fetch = (url, options) => {
  if (String(url).startsWith(base)) return realFetch(url, options);
  outside.calls.push({ url: String(url), options });
  return Promise.resolve().then(() => outside.handler(String(url), options));
};

after(() => {
  server.close();
  server.closeAllConnections();
  db.client.close();
  try { rmSync(dir, { recursive: true, force: true }); } catch { /* Windows may still hold the file */ }
});

export async function api(method, path, { body, token, cookie, raw, headers = {} } = {}) {
  const res = await fetch(base + path, {
    method,
    headers: {
      ...(body !== undefined || raw !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(cookie ? { Cookie: cookie } : {}),
      ...headers,
    },
    body: raw ?? (body === undefined ? undefined : JSON.stringify(body)),
  });
  const buffer = Buffer.from(await res.arrayBuffer());
  let data = null;
  try { data = JSON.parse(buffer.toString()); } catch { /* not JSON */ }
  return { status: res.status, data, buffer, headers: res.headers };
}

let counter = 0;
/** Registers a fresh person and returns { user, token, refreshToken, email, password }. */
export async function person(name = `user${++counter}`) {
  const email = `${name}@example.test`;
  const password = 'correct horse';
  const { status, data } = await api('POST', '/api/auth/register', { body: { username: name, email, password } });
  if (status !== 200) throw new Error(`register failed: ${status} ${JSON.stringify(data)}`);
  return { ...data, email, password };
}

export async function team(owner, name, { inviteOnly = false } = {}) {
  const { status, data } = await api('POST', inviteOnly ? '/api/teams/invite-only' : '/api/teams', { token: owner.token, body: { name } });
  if (status !== 200) throw new Error(`team failed: ${status} ${JSON.stringify(data)}`);
  return data.team;
}

export const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

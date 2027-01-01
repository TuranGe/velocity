// Copies an old velocity.db.json into the configured database: npm run db:import
//
//   skip-demo            leave out the demo people and teams
//   trust-discord-links  let old Discord links sign in again. The old version never
//                        checked them, so use this only if you know every account.
//
// The options have no dashes, because PowerShell and npm would swallow those.
import 'dotenv/config';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join, resolve } from 'path';
import { createClient } from '@libsql/client';
import { parseAvatar, saveAvatarStatements } from '../avatars.js';
const { batch, migrate, query } = await import('../db.js');

const args = process.argv.slice(2);
const unknown = args.filter((a) => !['skip-demo', 'trust-discord-links'].includes(a) && !a.endsWith('.json'));
if (unknown.length) {
  console.error(`Unknown option: ${unknown.join(', ')}`);
  process.exit(1);
}
const skipDemo = args.includes('skip-demo');
const trustLinks = args.includes('trust-discord-links');
const source = resolve(args.find((a) => a.endsWith('.json')) ?? 'velocity.db.json');

async function readLegacy() {
  const { data } = JSON.parse(readFileSync(source, 'utf8'));
  const dir = mkdtempSync(join(tmpdir(), 'velocity-import-'));
  const file = join(dir, 'legacy.db');
  writeFileSync(file, Uint8Array.from(data));
  const old = createClient({ url: `file:${file.replace(/\\/g, '/')}` });
  try {
    const all = async (sql) => (await old.execute(sql)).rows.map((r) => ({ ...r }));
    const [check] = await all('PRAGMA integrity_check');
    if (check.integrity_check !== 'ok') throw new Error('The old database is damaged.');
    const tables = {};
    for (const t of ['users', 'teams', 'team_members', 'sessions', 'tasks']) tables[t] = await all(`SELECT * FROM ${t}`);
    return tables;
  } finally {
    old.close();
    try { rmSync(dir, { recursive: true, force: true }); } catch { /* Windows may still hold the file */ }
  }
}

const old = await readLegacy();
await migrate();
if ((await query('SELECT 1 FROM users LIMIT 1')).length) {
  console.error('The target database already has users. Nothing was changed.');
  process.exit(1);
}

const keep = (userId) => !skipDemo || !String(userId).startsWith('demo-');
const users = old.users.filter((u) => keep(u.id));
const teams = old.teams.filter((t) => keep(t.created_by));
const teamIds = new Set(teams.map((t) => t.id));
const inTeam = (row) => !row.team_id || teamIds.has(row.team_id);

const notes = [];
const statements = [];
for (const u of users) {
  const isUpload = u.profile_image?.startsWith('data:');
  const discordId = u.discord_id ?? (u.provider === 'discord' ? u.provider_id : null);
  const trusted = trustLinks && discordId;
  statements.push(['INSERT INTO users (id, username, email, password, profile_image, provider, discord_id, bio, created_at) VALUES (?,?,?,?,?,?,?,?,?)',
    [u.id, u.username, u.email ?? null, u.password ?? null, isUpload ? null : u.profile_image ?? null, u.provider ?? 'local', trusted ? discordId : null, u.bio ?? '', u.created_at]]);
  if (trusted) statements.push(["INSERT INTO oauth_accounts (provider, provider_user_id, user_id) VALUES ('discord',?,?)", [discordId, u.id]]);
  if (isUpload) {
    try { statements.push(...saveAvatarStatements(u.id, parseAvatar(u.profile_image))); }
    catch (e) { notes.push(`${u.username}: photo not copied (${e.message}). It is still in the old file.`); }
  }
  if (!u.password && !trusted && u.provider !== 'demo') notes.push(`${u.username}: has no password and no confirmed Discord link, so nobody can sign in to it.`);
}
for (const t of teams) statements.push(['INSERT INTO teams (id, name, color, category, invite_code, created_by, created_at) VALUES (?,?,?,?,?,?,?)',
  [t.id, t.name, t.color, t.category, t.invite_code, t.created_by, t.created_at]]);
const members = old.team_members.filter((m) => keep(m.user_id) && inTeam(m));
for (const m of members) statements.push(['INSERT INTO team_members (team_id, user_id, role, joined_at) VALUES (?,?,?,?)', [m.team_id, m.user_id, m.role, m.joined_at]]);
const sessions = old.sessions.filter((s) => keep(s.user_id));
for (const s of sessions) statements.push(['INSERT INTO sessions (id, user_id, mode, duration, completed_at) VALUES (?,?,?,?,?)', [s.id, s.user_id, s.mode, s.duration, s.completed_at]]);
const tasks = old.tasks.filter((t) => keep(t.user_id) && inTeam(t));
for (const t of tasks) statements.push(['INSERT INTO tasks (id, user_id, team_id, text, type, done, pomodoros, spent, created_at, done_at) VALUES (?,?,?,?,?,?,?,?,?,?)',
  [t.id, t.user_id, t.team_id ?? null, t.text, t.type, t.done, t.pomodoros, t.spent, t.created_at, t.done_at ?? null]]);

await batch(statements); // all or nothing
console.log(`[DB] Copied ${users.length} users, ${teams.length} teams, ${members.length} memberships, ${sessions.length} sessions, ${tasks.length} tasks.`);
console.log(`[DB] The old file was not changed: ${source}`);
for (const n of notes) console.log(`  ! ${n}`);

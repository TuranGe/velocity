import { test } from 'node:test';
import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';
import { api, db, person, team } from './helpers.js';

const join = (p, code) => api('POST', '/api/teams/join', { token: p.token, body: { invite_code: code } });
const close = (p, t, invite_only = true) => api('PATCH', `/api/teams/${t.id}`, { token: p.token, body: { invite_only } });
const setRole = (by, t, who, role) => api('PATCH', `/api/teams/${t.id}/members/${who.user.id}/role`, { token: by.token, body: { role } });
const kick = (by, t, who) => api('DELETE', `/api/teams/${t.id}/members/${who.user.id}`, { token: by.token });
const transfer = (by, t, who) => api('POST', `/api/teams/${t.id}/transfer`, { token: by.token, body: { new_leader_id: who.user.id } });
const code = async (t) => (await db.query(
  'SELECT COALESCE(p.code, t.invite_code) AS code FROM teams t LEFT JOIN private_codes p ON p.team_id=t.id WHERE t.id=?', [t.id]))[0].code;

let n = 0;
/** An invite-only team with a leader, a moderator and a member. */
async function crew() {
  const [lead, mod, member, outsider] = [await person(), await person(), await person(), await person()];
  const t = await team(lead, `Crew ${++n}`, { inviteOnly: true });
  await join(mod, t.invite_code);
  await join(member, t.invite_code);
  await setRole(lead, t, mod, 'moderator');
  return { lead, mod, member, outsider, t };
}

test('only the leader and moderators of an invite-only team see its code', async () => {
  const { lead, mod, member, outsider, t } = await crew();
  const secret = await code(t);
  assert.match(secret, /^[A-Z2-9]{12}$/);
  for (const [name, p, sees] of [['leader', lead, true], ['moderator', mod, true], ['member', member, false], ['outsider', outsider, false], ['guest', undefined, false]]) {
    const list = await api('GET', '/api/teams', { token: p?.token });
    const one = await api('GET', `/api/teams/${t.id}`, { token: p?.token });
    const listed = list.data.teams.find((x) => x.id === t.id);
    assert.deepEqual([listed.invite_only, one.data.team.invite_only], [true, true], name);
    assert.deepEqual([listed.invite_code, one.data.team.invite_code], sees ? [secret, secret] : [undefined, undefined], name);
    assert.equal(list.buffer.includes(secret), sees, `${name}: nowhere else in the list`);
    assert.equal(one.buffer.includes(secret), sees, `${name}: nowhere else in the team`);
    assert.equal(list.headers.get('cache-control'), 'no-store');
  }
});

test('open teams work as before', async () => {
  const [a, b] = [await person(), await person()];
  const t = await team(a, 'Open Door');
  assert.equal(t.invite_only, false);
  assert.equal((await api('GET', `/api/teams/${t.id}`)).data.team.invite_code, t.invite_code);
  const joined = await join(b, t.invite_code);
  assert.deepEqual([joined.status, joined.data.team.invite_code], [200, t.invite_code]);
});

test('joining with the code works, and the answer does not repeat it', async () => {
  const { outsider, t } = await crew();
  const secret = await code(t);
  const joined = await join(outsider, secret.toLowerCase());
  assert.deepEqual([joined.status, joined.data.team.id, joined.data.team.invite_only], [200, t.id, true]);
  assert.ok(!joined.buffer.includes(secret));
});

test('only the leader changes the setting, and only to true or false', async () => {
  const { lead, mod, member, outsider, t } = await crew();
  for (const p of [mod, member, outsider]) assert.equal((await close(p, t, false)).status, 403);
  assert.equal((await api('PATCH', `/api/teams/${t.id}`, { body: { invite_only: false } })).status, 401);
  assert.equal((await api('PATCH', `/api/teams/${t.id}`, { token: lead.token, body: {} })).status, 400);
  for (const value of [null, 0, 1, 'false', {}]) assert.equal((await close(lead, t, value)).status, 400, String(value));
  // Asking for it in the wrong place is an error, never an open team.
  for (const value of [true, false, null]) assert.equal((await api('POST', '/api/teams', { token: lead.token, body: { name: 'Nope', invite_only: value } })).status, 400);
  assert.equal((await db.query("SELECT 1 FROM teams WHERE name='Nope'")).length, 0);
  assert.equal((await api('POST', '/api/teams/invite-only', { body: { name: 'Nope' } })).status, 401);
  assert.equal((await api('GET', `/api/teams/${t.id}`)).data.team.invite_only, true);
});

test('closing a team replaces the code everybody could read', async () => {
  const [a, b] = [await person(), await person()];
  const t = await team(a, 'Closing Time');
  const closed = await close(a, t);
  const secret = closed.data.team.invite_code;
  assert.notEqual(secret, t.invite_code);
  assert.equal((await join(b, t.invite_code)).status, 404);
  assert.equal((await close(a, t)).data.team.invite_code, secret, 'closing it again changes nothing');
  assert.equal((await close(a, t, false)).data.team.invite_code, secret);
  assert.equal((await api('GET', `/api/teams/${t.id}`)).data.team.invite_code, secret, 'an open team shows its code again');
  assert.equal((await join(b, secret)).status, 200);
});

test('an older deployment on the same database can neither show nor use the code', async () => {
  const [a, b] = [await person(), await person()];
  const made = await team(a, 'Made Private', { inviteOnly: true });
  const closed = await team(a, 'Turned Private');
  await close(a, closed);
  for (const t of [made, closed]) {
    const secret = await code(t);
    const [old] = await db.query('SELECT * FROM teams WHERE id=?', [t.id]); // its query for lists and details
    assert.ok(!JSON.stringify(old).includes(secret));
    const found = await db.query('SELECT 1 FROM teams WHERE invite_code=?', [old.invite_code.toUpperCase()]); // its query for joining
    assert.equal(found.length, 0);
    assert.ok([400, 404].includes((await join(b, old.invite_code)).status), 'the stand-in opens nothing');
  }
});

test('deleting an invite-only team removes its code as well', async () => {
  const [a, b] = [await person(), await person()];
  const [one, two] = [await team(a, 'Gone One', { inviteOnly: true }), await team(b, 'Gone Two', { inviteOnly: true })];
  assert.equal((await api('DELETE', `/api/teams/${one.id}`, { token: a.token })).status, 200);
  assert.equal((await api('DELETE', `/api/teams/${two.id}/leave`, { token: b.token })).status, 200);
  assert.equal((await db.query('SELECT 1 FROM private_codes WHERE team_id IN (?,?)', [one.id, two.id])).length, 0);
});

test('whoever loses access can no longer use the code', async () => {
  const cases = {
    'moderator demoted': ({ lead, mod, t }) => setRole(lead, t, mod, 'member'),
    'moderator removed': ({ lead, mod, t }) => kick(lead, t, mod),
    'moderator left': ({ mod, t }) => api('DELETE', `/api/teams/${t.id}/leave`, { token: mod.token }),
    'leader handed over': ({ lead, member, t }) => transfer(lead, t, member),
    'member removed': ({ mod, member, t }) => kick(mod, t, member),
  };
  for (const [name, act] of Object.entries(cases)) {
    const c = await crew();
    const before = await code(c.t);
    assert.equal((await act(c)).status, 200, name);
    assert.notEqual(await code(c.t), before, name);
    assert.equal((await join(c.outsider, before)).status, 404, name);
  }
});

test('the code stays when nobody loses access', async () => {
  const c = await crew();
  const before = await code(c.t);
  const unchanged = async (name, request, status) => {
    assert.equal((await request).status, status, name);
    assert.equal(await code(c.t), before, name);
  };
  await unchanged('promoted', setRole(c.lead, c.t, c.member, 'moderator'), 200);
  await unchanged('refused role change', setRole(c.mod, c.t, c.member, 'member'), 403);
  await unchanged('refused removal', kick(c.mod, c.t, c.member), 403);
  await unchanged('handed to a stranger', transfer(c.lead, c.t, c.outsider), 404);
  await unchanged('leader cannot leave', api('DELETE', `/api/teams/${c.t.id}/leave`, { token: c.lead.token }), 400);

  const d = await crew();
  const old = await code(d.t);
  await setRole(d.lead, d.t, d.member, 'member');
  assert.equal(await code(d.t), old, 'a member stays a member');
  await api('DELETE', `/api/teams/${d.t.id}/leave`, { token: d.member.token });
  assert.equal(await code(d.t), old, 'a member left');

  const a = await person(); const b = await person();
  const open = await team(a, 'Still Open');
  await join(b, open.invite_code);
  await kick(a, open, b);
  assert.equal(await code(open), open.invite_code, 'open teams keep theirs');
});

test('an expired token is refused instead of being treated as a guest', async () => {
  const { lead, t } = await crew();
  const expired = jwt.sign({ id: lead.user.id, username: 'x' }, process.env.JWT_SECRET, { expiresIn: -10, issuer: 'velocity/2' });
  for (const path of ['/api/teams', `/api/teams/${t.id}`]) {
    assert.equal((await api('GET', path, { token: expired })).status, 401);
    assert.equal((await api('GET', path)).status, 200);
  }
});

test('nobody slips in with the old code while the team is being closed', async () => {
  for (let i = 0; i < 15; i++) {
    const [a, b] = [await person(), await person()];
    const t = await team(a, `Closing ${i}`);
    const [closed, joined] = await Promise.all([close(a, t), join(b, t.invite_code)]);
    assert.equal(closed.status, 200);
    assert.ok([200, 404].includes(joined.status), String(joined.status));
    const inside = (await db.query('SELECT 1 FROM team_members WHERE team_id=? AND user_id=?', [t.id, b.user.id])).length === 1;
    assert.equal(inside, joined.status === 200);
    assert.ok(!joined.buffer.includes(closed.data.team.invite_code), 'the new code is not handed out either');
  }
});

test('a leader who is handing over cannot keep the new code', async () => {
  for (let i = 0; i < 10; i++) {
    const { lead, member, t } = await crew();
    await close(lead, t, false);
    await Promise.all([transfer(lead, t, member), close(lead, t)]);
    const seen = (await api('GET', `/api/teams/${t.id}`, { token: lead.token })).data.team;
    assert.equal(seen.invite_code, seen.invite_only ? undefined : await code(t));
  }
});

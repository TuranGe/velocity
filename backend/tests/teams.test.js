import { test } from 'node:test';
import assert from 'node:assert/strict';
import { api, db, person, team } from './helpers.js';

const roles = async (teamId) => Object.fromEntries(
  (await db.query('SELECT user_id, role FROM team_members WHERE team_id=?', [teamId])).map((m) => [m.user_id, m.role]));
const join = (p, t) => api('POST', '/api/teams/join', { token: p.token, body: { invite_code: t.invite_code.toLowerCase() } });

test('create, list, join and leave', async () => {
  const [a, b] = [await person(), await person()];
  const t = await team(a, 'First Team');
  assert.equal((await join(b, t)).status, 200);
  assert.equal((await join(b, t)).status, 409);
  assert.equal((await api('POST', '/api/teams/join', { token: b.token, body: { invite_code: 'NOPE' } })).status, 404);

  const listed = (await api('GET', '/api/teams')).data.teams.find((x) => x.id === t.id);
  assert.deepEqual([listed.member_count, listed.members.length, listed.creator_name], [2, 2, a.user.username]);
  const one = (await api('GET', `/api/teams/${t.id}`)).data.team;
  assert.deepEqual([one.member_count, one.members[0].role], [2, 'leader']);

  assert.equal((await api('DELETE', `/api/teams/${t.id}/leave`, { token: b.token })).status, 200);
  assert.deepEqual(await roles(t.id), { [a.user.id]: 'leader' });
});

test('invalid team data is refused', async () => {
  const a = await person();
  const create = (body) => api('POST', '/api/teams', { token: a.token, body });
  for (const body of [{}, { name: ' ' }, { name: {} }, { name: 'x'.repeat(41) }, { name: 'ok', category: 'nope' },
    { name: 'ok', color: 'red;background:url(//evil.test)' }, { name: 'ok', color: '#fff' }])
    assert.equal((await create(body)).status, 400, JSON.stringify(body));
  for (const q of ['limit=0', 'limit=-1', 'limit=abc', 'limit=1000', 'category=nope', 'limit=1&limit=2'])
    assert.equal((await api('GET', `/api/teams?${q}`)).status, 400, q);
  assert.equal((await create({ name: 'Unique' })).status, 200);
  assert.equal((await create({ name: 'Unique' })).status, 409);
});

test('parallel requests cannot get past the team limits', async () => {
  const a = await person();
  const made = await Promise.all(Array.from({ length: 8 }, (_, i) =>
    api('POST', '/api/teams', { token: a.token, body: { name: `Parallel ${i}` } })));
  assert.equal(made.filter((r) => r.status === 200).length, 3);
  assert.equal(made.filter((r) => r.status === 403).length, 5);

  const teams = [];
  for (let i = 0; i < 12; i++) teams.push(await team(await person(), `Joinable ${i}`));
  const b = await person();
  const joined = await Promise.all(teams.map((t) => join(b, t)));
  assert.equal(joined.filter((r) => r.status === 200).length, 10);
  const [{ c }] = await db.query('SELECT COUNT(*) AS c FROM team_members WHERE user_id=?', [b.user.id]);
  assert.equal(c, 10);
});

test('the list can be read page by page', async () => {
  const all = (await api('GET', '/api/teams')).data.teams.map((t) => t.id);
  assert.ok(all.length > 5);
  const paged = [];
  for (let offset = 0; offset < all.length; offset += 4)
    paged.push(...(await api('GET', `/api/teams?limit=4&offset=${offset}`)).data.teams.map((t) => t.id));
  assert.deepEqual(paged, all);
});

test('a former leader cannot act on a team they have just handed over', async () => {
  for (let i = 0; i < 15; i++) {
    const [a, b] = [await person(), await person()];
    const t = await team(a, `Race ${i}`);
    await join(b, t);
    const [moved, deleted] = await Promise.all([
      api('POST', `/api/teams/${t.id}/transfer`, { token: a.token, body: { new_leader_id: b.user.id } }),
      api('DELETE', `/api/teams/${t.id}`, { token: a.token }),
    ]);
    const left = await roles(t.id);
    if (moved.status === 200) {
      assert.notEqual(deleted.status, 200, 'handed over and deleted at once');
      assert.deepEqual(left, { [a.user.id]: 'member', [b.user.id]: 'leader' });
    } else {
      assert.equal(deleted.status, 200);
      assert.deepEqual(left, {});
    }
  }
});

test('nobody is told they left while they are becoming the leader', async () => {
  for (let i = 0; i < 10; i++) {
    const [a, b] = [await person(), await person()];
    const t = await team(a, `Goodbye ${i}`);
    await join(b, t);
    const [, left] = await Promise.all([
      api('POST', `/api/teams/${t.id}/transfer`, { token: a.token, body: { new_leader_id: b.user.id } }),
      api('DELETE', `/api/teams/${t.id}/leave`, { token: b.token }),
    ]);
    const now = await roles(t.id);
    assert.equal(left.status === 200, !(b.user.id in now));
    assert.equal(Object.values(now).filter((r) => r === 'leader').length, 1);
  }
});

test('a team is never created without its leader', async () => {
  const a = await person();
  await assert.rejects(db.batch([
    ["INSERT INTO teams (id, name, invite_code, created_by) VALUES ('half','Half','HALF',?)", [a.user.id]],
    ["INSERT INTO team_members (team_id, user_id, role) VALUES ('half','missing-user','leader')"],
  ]));
  assert.equal((await db.query("SELECT 1 FROM teams WHERE id='half'")).length, 0);
});

test('leadership moves to one member and never splits', async () => {
  const [a, b, c, outsider] = [await person(), await person(), await person(), await person()];
  const t = await team(a, 'Handover');
  await join(b, t); await join(c, t);
  const transfer = (from, to) => api('POST', `/api/teams/${t.id}/transfer`, { token: from.token, body: { new_leader_id: to.user.id } });

  assert.equal((await transfer(b, c)).status, 403);
  assert.equal((await transfer(a, outsider)).status, 404);
  assert.equal((await transfer(a, a)).status, 400);
  assert.equal((await roles(t.id))[a.user.id], 'leader', 'failed attempts leave the leader in place');

  await Promise.all([transfer(a, b), transfer(a, c)]);
  const after = Object.values(await roles(t.id)).filter((r) => r === 'leader');
  assert.equal(after.length, 1);
});

test('a leader cannot walk away from others, and an empty team is removed with its tasks', async () => {
  const [a, b] = [await person(), await person()];
  const t = await team(a, 'Leaving');
  await join(b, t);
  await api('POST', '/api/tasks', { token: a.token, body: { text: 'shared', team_id: t.id, type: 'team' } });
  const leave = (p) => api('DELETE', `/api/teams/${t.id}/leave`, { token: p.token });

  const refused = await leave(a);
  assert.deepEqual([refused.status, refused.data.code], [400, 'TRANSFER_REQUIRED']);
  assert.equal((await db.query('SELECT 1 FROM tasks WHERE team_id=?', [t.id])).length, 1);
  await leave(b);
  assert.equal((await leave(a)).status, 200);
  for (const table of ['teams WHERE id', 'tasks WHERE team_id', 'team_members WHERE team_id'])
    assert.equal((await db.query(`SELECT 1 FROM ${table}=?`, [t.id])).length, 0, table);
});

test('roles decide who may manage a team', async () => {
  const [lead, mod, mem, outsider] = [await person(), await person(), await person(), await person()];
  const t = await team(lead, 'Roles');
  await join(mod, t); await join(mem, t);
  const setRole = (by, who, role) => api('PATCH', `/api/teams/${t.id}/members/${who.user.id}/role`, { token: by.token, body: { role } });
  const kick = (by, who) => api('DELETE', `/api/teams/${t.id}/members/${who.user.id}`, { token: by.token });

  assert.equal((await setRole(mem, mem, 'moderator')).status, 403);
  assert.equal((await setRole(lead, mod, 'leader')).status, 400);
  assert.equal((await setRole(lead, mod, 'moderator')).status, 200);
  assert.equal((await kick(outsider, mem)).status, 403);
  assert.equal((await kick(mem, mod)).status, 403);
  assert.equal((await kick(mod, lead)).status, 403);
  assert.equal((await kick(mod, mem)).status, 200);
  assert.equal((await api('DELETE', `/api/teams/${t.id}`, { token: mod.token })).status, 403);
  assert.equal((await api('DELETE', `/api/teams/${t.id}`, { token: lead.token })).status, 200);
  assert.equal((await api('GET', `/api/teams/${t.id}`)).status, 404);
});

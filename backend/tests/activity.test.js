// Sessions, tasks, leaderboard and public profiles.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { api, db, person, PNG, team } from './helpers.js';

const DAY = 86400;
const now = () => Math.floor(Date.now() / 1000);
let n = 0;
const sessionAt = (p, at, duration = 1500, mode = 'focus') =>
  db.run('INSERT INTO sessions (id, user_id, mode, duration, completed_at) VALUES (?,?,?,?,?)', [`s${++n}`, p.user.id, mode, duration, at]);

test('sessions are checked, counted per day and add up to a streak', async () => {
  const p = await person();
  const post = (body) => api('POST', '/api/sessions', { token: p.token, body });
  for (const duration of [undefined, null, '1500', 5, 7201, -1, {}, [1500], true]) assert.equal((await post({ duration })).status, 400, String(duration));
  assert.equal((await api('POST', '/api/sessions', { body: { duration: 1500 } })).status, 401);
  assert.equal((await post({ duration: 1500 })).status, 200);

  await sessionAt(p, now() - DAY - 60, 600);
  await sessionAt(p, now() - DAY - 120, 600);
  await sessionAt(p, now() - 2 * DAY - 60);
  await sessionAt(p, now() - 4 * DAY - 60);
  await sessionAt(p, now() - 30 * DAY);
  const { data } = await api('GET', '/api/sessions/me', { token: p.token });
  assert.deepEqual(data.daily.map((d) => d.sessions), [0, 0, 1, 0, 1, 2, 1]);
  assert.deepEqual(data.daily[5], { day: 5, sessions: 2, total_seconds: 1200 });
  assert.equal(data.currentStreak, 3);
  assert.equal(data.stats.total_sessions, 6);
  assert.equal((await api('GET', '/api/sessions/me?limit=-1', { token: p.token })).status, 400);
});

test('last week runs from Monday to Sunday', async () => {
  const p = await person();
  const { data: empty } = await api('GET', '/api/sessions/last-week', { token: p.token });
  assert.deepEqual([empty.stats.total_sessions, empty.daily.length], [0, 7]);
  assert.equal(new Date(empty.weekStart * 1000).getUTCDay(), 1);
  await sessionAt(p, empty.weekStart);
  await sessionAt(p, empty.weekEnd - 1, 900);
  await sessionAt(p, empty.weekStart - 1);
  await sessionAt(p, empty.weekEnd);
  const { data } = await api('GET', '/api/sessions/last-week', { token: p.token });
  assert.deepEqual([data.stats.total_sessions, data.stats.total_seconds, data.streak], [2, 2400, 1]);
  assert.deepEqual([data.daily[0].sessions, data.daily[6].sessions], [1, 1]);
});

test('breaks are kept but never count as focus time', async () => {
  const [p, rester] = [await person('worker'), await person('rester')];
  const t = await team(p, 'Break Room');
  await api('POST', '/api/teams/join', { token: rester.token, body: { invite_code: t.invite_code } });
  const me = async (who) => (await api('GET', '/api/sessions/me', { token: who.token })).data;
  const { weekStart } = (await api('GET', '/api/sessions/last-week', { token: p.token })).data;

  // Today has every mode, yesterday only a break, and the day before a custom session.
  for (const [mode, duration] of [['focus', 1500], ['custom', 600], ['short-break', 300], ['long-break', 900]])
    assert.equal((await api('POST', '/api/sessions', { token: p.token, body: { mode, duration } })).status, 200);
  await sessionAt(p, now() - DAY - 60, 300, 'short-break');
  await sessionAt(p, now() - 2 * DAY - 60, 600, 'custom');
  await sessionAt(rester, now() - 60, 300, 'short-break');
  await sessionAt(rester, now() - 60, 900, 'long-break');

  const mine = await me(p);
  assert.deepEqual([mine.stats.total_sessions, mine.stats.total_seconds, mine.stats.focus_sessions], [3, 2700, 1]);
  assert.deepEqual(mine.daily.map((d) => d.sessions), [0, 0, 0, 0, 1, 0, 2]);
  assert.equal(mine.currentStreak, 1, 'a day with only a break ends the streak');
  assert.deepEqual(mine.sessions.map((s) => s.mode).sort(), ['custom', 'custom', 'focus', 'long-break', 'short-break', 'short-break']);

  const resting = await me(rester);
  assert.deepEqual([resting.stats.total_sessions, resting.stats.total_seconds, resting.currentStreak, resting.sessions.length], [0, 0, 0, 2]);

  for (const period of ['week', 'month', 'alltime']) {
    const get = async (q) => (await api('GET', `/api/leaderboard?period=${period}&${q}`)).data.leaderboard;
    assert.deepEqual((await get('search=worker')).map((r) => [r.sessions, r.total_seconds]), [[3, 2700]], period);
    assert.deepEqual((await get('search=rester')).map((r) => [r.sessions, r.rank]), [[0, null]], period);
    assert.ok(!(await get('limit=100')).some((r) => r.username === 'rester'), period);
  }

  const profile = (await api('GET', '/api/users/rester/profile')).data;
  assert.deepEqual([profile.stats.total_sessions, profile.stats.total_seconds, profile.recentSessions.length], [0, 0, 2]);
  const { members } = (await api('GET', `/api/teams/${t.id}`)).data.team;
  assert.deepEqual(Object.fromEntries(members.map((m) => [m.username, m.sessions])), { worker: 3, rester: 0 });

  await sessionAt(p, weekStart + 60, 1500);
  await sessionAt(p, weekStart + 120, 300, 'short-break');
  await sessionAt(p, weekStart + 6 * DAY, 900, 'long-break');
  const last = (await api('GET', '/api/sessions/last-week', { token: p.token })).data;
  assert.equal(last.daily[0].total_seconds, 1500);
});

test('tasks belong to their owner', async () => {
  const [a, b] = [await person(), await person()];
  const made = await api('POST', '/api/tasks', { token: a.token, body: { text: '  write tests  ', pomodoros: 120 } });
  assert.deepEqual([made.data.task.text, made.data.task.pomodoros], ['write tests', 120]);
  const path = `/api/tasks/${made.data.task.id}`;
  assert.equal((await api('PATCH', path, { token: b.token, body: { done: true } })).status, 403);
  assert.equal((await api('DELETE', path, { token: b.token })).status, 403);
  const done = await api('PATCH', path, { token: a.token, body: { done: true, spent: 12.4, text: 'done' } });
  assert.deepEqual([done.data.task.done, done.data.task.spent, done.data.task.text], [1, 12, 'done']);
  assert.ok(done.data.task.done_at);
  assert.equal((await api('GET', '/api/tasks', { token: b.token })).data.tasks.length, 0);
  assert.equal((await api('DELETE', path, { token: a.token })).status, 200);
  assert.equal((await api('PATCH', path, { token: a.token, body: {} })).status, 404);
  for (const body of [{}, { text: '' }, { text: {} }, { text: 'x', type: 'nope' }, { text: 'x', team_id: {} }])
    assert.equal((await api('POST', '/api/tasks', { token: a.token, body })).status, 400, JSON.stringify(body));
});

test('team tasks are for members', async () => {
  const [a, b] = [await person(), await person()];
  const t = await team(a, 'Task Team');
  assert.equal((await api('POST', '/api/tasks', { token: b.token, body: { text: 'x', team_id: t.id } })).status, 403);
  await api('POST', '/api/tasks', { token: a.token, body: { text: 'x', team_id: t.id } });
  assert.equal((await api('GET', `/api/tasks/team/${t.id}`, { token: a.token })).data.tasks.length, 1);
  assert.equal((await api('GET', `/api/tasks/team/${t.id}`, { token: b.token })).status, 403);
});

test('the leaderboard ranks, pages and searches', async () => {
  const people = [];
  for (let i = 0; i < 5; i++) {
    const p = await person(`rank${i}`);
    for (let k = 0; k < 20 - i; k++) await sessionAt(p, now() - 60);
    people.push(p);
  }
  await person('rankless');
  const get = async (q) => (await api('GET', `/api/leaderboard?${q}`)).data;

  const top = (await get('period=week&limit=3')).leaderboard;
  assert.deepEqual(top.map((r) => [r.username, r.rank, r.sessions]), [['rank0', 1, 20], ['rank1', 2, 19], ['rank2', 3, 18]]);
  assert.deepEqual((await get('limit=2&offset=2')).leaderboard.map((r) => r.rank), [3, 4]);

  const found = await get('search=RANK3');
  assert.deepEqual(found.leaderboard.map((r) => [r.username, r.rank]), [['rank3', 4]]);
  assert.deepEqual(found.context.map((r) => [r.rank, r.isMatch]).slice(0, 4), [[2, false], [3, false], [4, true], [5, false]]);
  assert.deepEqual((await get('search=rankless')).leaderboard.map((r) => [r.sessions, r.rank]), [[0, null]]);
  assert.equal((await get('search=%25')).leaderboard.length, 0, 'a percent sign is not a wildcard');

  for (const q of ['limit=abc', 'limit=-5', 'limit=101', 'offset=-1', 'offset=1e9', 'period=year', 'search[a]=1'])
    assert.equal((await api('GET', `/api/leaderboard?${q}`)).status, 400, q);
});

test('public profiles work and show nothing private', async () => {
  const p = await person('public.person');
  await sessionAt(p, now() - 60);
  await api('PATCH', '/api/auth/me', { token: p.token, body: { profile_image: PNG } });
  const { status, data } = await api('GET', '/api/users/Public.Person/profile');
  assert.equal(status, 200);
  assert.deepEqual([data.stats.total_sessions, data.recentSessions.length], [1, 1]);
  assert.ok(!JSON.stringify(data).includes('example.test'), 'no email');
  assert.equal(data.user.password, undefined);
  assert.equal((await api('GET', '/api/users/nobody/profile')).status, 404);

  for (const path of ['/api/leaderboard?limit=100', '/api/teams', '/api/users/public.person/profile'])
    assert.ok(!(await api('GET', path)).buffer.includes('base64'), `${path} carries no image data`);
});

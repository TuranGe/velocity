import { Router } from 'express';
import { randomInt, randomUUID } from 'crypto';
import { batch, isConstraintError, query, run } from '../db.js';
import { HttpError, integer, oneOf, text, wrap } from '../http.js';
import { auth, guestOrAuth, teamRole } from '../middleware.js';
import { IS_FOCUS } from '../modes.js';

const router = Router();

const TEAM_CATEGORIES = ['general', 'productivity', 'study', 'work', 'gaming', 'social'];
const MAX_TEAMS_CREATED = 3;
const MAX_TEAMS_JOINED = 10;
// The role checked before a write may be gone by the time it runs, for example after
// a transfer. This repeats the check inside the write. Arguments: team, user, role.
const STILL_HAS_ROLE = 'EXISTS (SELECT 1 FROM team_members WHERE team_id=? AND user_id=? AND role=?)';
const CHANGED_MEANWHILE = 'The team has just changed, please reload and try again';
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

const randomCode = (length) => Array.from({ length }, () => CODE_CHARS[randomInt(CODE_CHARS.length)]).join('');
// Everybody can read the code of an open team, so it only has to be unique. The code
// of an invite-only team is a key and has to be impossible to guess. It is also longer
// than any open code, so the two kinds can't be mixed up.
const openCode = (name) => name.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5) + randomCode(5);
const secretCode = () => randomCode(12);

/** Runs a write that stores a new code, and repeats it if that code is taken already. */
async function withCode(makeCode, write) {
  for (let attempt = 1; ; attempt++) {
    try { return await write(makeCode()); }
    catch (e) {
      const taken = isConstraintError(e, 'teams.invite_code') || isConstraintError(e, 'private_codes.code');
      if (attempt === 3 || !taken) throw e;
    }
  }
}

/**
 * Replaces the code of an invite-only team when somebody who knows it loses access.
 * Belongs in the same batch, before the change itself and with the same condition.
 */
const renewCode = (code, teamId, condition, args) =>
  [`UPDATE private_codes SET code=? WHERE team_id=? AND ${condition}`, [code, teamId, ...args]];

// teams.invite_code can't be empty. This stands in while the real code is private. It
// opens nothing, since entered codes are in capitals.
const placeholder = (teamId) => `private:${teamId}`;

// Takes the code twice.
const TEAM_WITH_CODE = 'SELECT id FROM teams WHERE invite_code=? UNION ALL SELECT team_id FROM private_codes WHERE code=?';

// The viewer's role is read together with the code, so the two always match.
// The first argument of a query that uses this is the viewer's id.
const TEAM_FIELDS = `t.id, t.name, t.color, t.category, t.created_by, t.created_at, t.invite_code,
  (SELECT code FROM private_codes p WHERE p.team_id=t.id) as private_code,
  (SELECT role FROM team_members v WHERE v.team_id=t.id AND v.user_id=?) as viewer_role`;

/** The only way a team leaves this file: with its code for those who may see it. */
function present({ viewer_role, private_code, invite_code, ...team }) {
  const inviteOnly = private_code !== null;
  const seesCode = !inviteOnly || viewer_role === 'leader' || viewer_role === 'moderator';
  return { ...team, invite_only: inviteOnly, ...(seesCode ? { invite_code: private_code ?? invite_code } : {}) };
}

async function findTeam(teamId, viewerId) {
  const [team] = await query(`SELECT ${TEAM_FIELDS} FROM teams t WHERE t.id=?`, [viewerId ?? null, teamId]);
  return team && present(team);
}


/** Members of the given teams, grouped by team id, in one query. */
async function membersOf(teamIds, order) {
  const byTeam = new Map(teamIds.map((id) => [id, []]));
  if (!teamIds.length) return byTeam;
  const rows = await query(`
    SELECT tm.team_id, u.id, u.username, u.profile_image, tm.role,
           (SELECT COUNT(*) FROM sessions s WHERE s.user_id=u.id AND ${IS_FOCUS}) as sessions
    FROM team_members tm JOIN users u ON u.id=tm.user_id
    WHERE tm.team_id IN (${teamIds.map(() => '?').join(',')})
    ORDER BY ${order}
  `, teamIds);
  for (const { team_id, ...member } of rows) byTeam.get(team_id).push(member);
  return byTeam;
}

router.get('/', guestOrAuth, wrap(async (req, res) => {
  const category = oneOf(req.query.category, 'category', TEAM_CATEGORIES);
  const limit = integer(req.query.limit, 'limit', { min: 1, max: 100, fallback: 100 });
  const offset = integer(req.query.offset, 'offset', { min: 0, max: 100000, fallback: 0 });
  const teams = await query(`
    SELECT ${TEAM_FIELDS}, COUNT(tm.user_id) as member_count, u.username as creator_name
    FROM teams t
    LEFT JOIN team_members tm ON tm.team_id=t.id
    LEFT JOIN users u ON u.id=t.created_by
    ${category ? 'WHERE t.category=?' : ''} GROUP BY t.id
    ORDER BY member_count DESC, t.created_at DESC, t.id
    LIMIT ? OFFSET ?
  `, [req.user?.id ?? null, ...(category ? [category] : []), limit, offset]);
  const members = await membersOf(teams.map((t) => t.id), 'sessions DESC');
  res.json({ teams: teams.map((team) => ({ ...present(team), members: members.get(team.id) })) });
}));

router.get('/:teamId', guestOrAuth, wrap(async (req, res) => {
  const team = await findTeam(req.params.teamId, req.user?.id);
  if (!team) return res.status(404).json({ error: 'Team not found' });
  const members = (await membersOf([team.id],
    "CASE tm.role WHEN 'leader' THEN 0 WHEN 'moderator' THEN 1 ELSE 2 END, sessions DESC")).get(team.id);
  res.json({ team: { ...team, member_count: members.length, members } });
}));

const createTeam = (inviteOnly) => wrap(async (req, res) => {
  if (req.body.invite_only !== undefined) throw new HttpError(400, 'Use /api/teams/invite-only to create an invite-only team');
  const name = text(req.body.name, 'name', { max: 40 });
  const category = oneOf(req.body.category, 'category', TEAM_CATEGORIES, 'general');
  const color = text(req.body.color, 'color', { max: 7, optional: true }) ?? '#f97316';
  // The color ends up in a style attribute, so nothing but a hex value may pass.
  if (!/^#[0-9a-f]{6}$/i.test(color)) throw new HttpError(400, 'color must look like #f97316');

  const userId = req.user.id;
  const id = randomUUID();

  let created;
  try {
    [created] = await withCode(inviteOnly ? secretCode : () => openCode(name), (code) => batch([
      [`INSERT INTO teams (id, name, color, category, invite_code, created_by) SELECT ?,?,?,?,?,?
        WHERE (SELECT COUNT(*) FROM teams WHERE created_by=?) < ?
          AND (SELECT COUNT(*) FROM team_members WHERE user_id=?) < ?`,
        [id, name, color, category, inviteOnly ? placeholder(id) : code, userId, userId, MAX_TEAMS_CREATED, userId, MAX_TEAMS_JOINED]],
      ["INSERT INTO team_members (team_id, user_id, role) SELECT id, created_by, 'leader' FROM teams WHERE id=?", [id]],
      ...(inviteOnly ? [['INSERT INTO private_codes (team_id, code) SELECT id, ? FROM teams WHERE id=?', [code, id]]] : []),
    ]));
  } catch (e) {
    if (isConstraintError(e, 'teams.name')) throw new HttpError(409, 'Team name already taken');
    throw e;
  }
  if (!created) {
    const [{ c }] = await query('SELECT COUNT(*) as c FROM teams WHERE created_by=?', [userId]);
    throw new HttpError(403, c >= MAX_TEAMS_CREATED
      ? `You can only create up to ${MAX_TEAMS_CREATED} teams`
      : `You can only join up to ${MAX_TEAMS_JOINED} teams`);
  }
  const team = await findTeam(id, userId);
  res.json({ team, invite_code: team?.invite_code });
});

// Invite-only teams have their own address. An older server doesn't know it and refuses,
// where it would have ignored a setting and created a team that is open to everyone.
router.post('/', auth, createTeam(false));
router.post('/invite-only', auth, createTeam(true));

router.post('/join', auth, wrap(async (req, res) => {
  const code = text(req.body.invite_code, 'invite_code', { max: 40 }).toUpperCase();
  const byCode = () => query(TEAM_WITH_CODE, [code, code]);
  const [match] = await byCode();
  if (!match) throw new HttpError(404, 'Invalid invite code');

  let joined;
  try {
    joined = await run(
      `INSERT INTO team_members (team_id, user_id, role) SELECT ?,?,'member'
       WHERE ? IN (${TEAM_WITH_CODE})
         AND (SELECT COUNT(*) FROM team_members WHERE user_id=?) < ?`,
      [match.id, req.user.id, match.id, code, code, req.user.id, MAX_TEAMS_JOINED]
    );
  } catch (e) {
    if (isConstraintError(e, 'team_members')) throw new HttpError(409, 'Already a member of this team');
    throw e;
  }
  if (!joined) {
    // The code may have been replaced since it was looked up.
    if (!(await byCode()).length) throw new HttpError(404, 'Invalid invite code');
    throw new HttpError(403, `You can only join up to ${MAX_TEAMS_JOINED} teams`);
  }
  res.json({ team: await findTeam(match.id, req.user.id), message: 'Joined team' });
}));

router.delete('/:teamId/leave', auth, teamRole, wrap(async (req, res) => {
  const { teamId } = req.params;
  const userId = req.user.id;
  if (req.teamRole !== 'leader') {
    const [, left] = await withCode(secretCode, (code) => batch([
      renewCode(code, teamId, STILL_HAS_ROLE, [teamId, userId, 'moderator']),
      ["DELETE FROM team_members WHERE team_id=? AND user_id=? AND role != 'leader'", [teamId, userId]],
    ]));
    if (!left) throw new HttpError(409, CHANGED_MEANWHILE);
    return res.json({ message: 'Left team' });
  }
  // A leader can only leave an otherwise empty team, which then goes away with them.
  const alone = 'NOT EXISTS (SELECT 1 FROM team_members WHERE team_id=? AND user_id!=?)';
  const [, , , deleted] = await batch([
    [`DELETE FROM private_codes WHERE team_id=? AND ${alone}`, [teamId, teamId, userId]],
    [`DELETE FROM tasks WHERE team_id=? AND ${alone}`, [teamId, teamId, userId]],
    [`DELETE FROM team_members WHERE team_id=? AND ${alone}`, [teamId, teamId, userId]],
    ['DELETE FROM teams WHERE id=? AND NOT EXISTS (SELECT 1 FROM team_members WHERE team_id=?)', [teamId, teamId]],
  ]);
  if (!deleted) throw new HttpError(400, 'Transfer leadership before leaving the team', 'TRANSFER_REQUIRED');
  res.json({ message: 'Team deleted (you were the only member)' });
}));

router.post('/:teamId/transfer', auth, teamRole, wrap(async (req, res) => {
  const { teamId } = req.params;
  if (req.teamRole !== 'leader') return res.status(403).json({ error: 'Only the team leader can transfer leadership' });
  const newLeader = text(req.body.new_leader_id, 'new_leader_id', { max: 64 });
  if (newLeader === req.user.id) throw new HttpError(400, 'You already lead this team');

  // The second step only applies once the first one has freed the leader role.
  const newLeaderIsMember = 'EXISTS (SELECT 1 FROM team_members WHERE team_id=? AND user_id=?)';
  const [, , promoted] = await withCode(secretCode, (code) => batch([
    renewCode(code, teamId, `${STILL_HAS_ROLE} AND ${newLeaderIsMember}`, [teamId, req.user.id, 'leader', teamId, newLeader]),
    [`UPDATE team_members SET role='member' WHERE team_id=? AND user_id=? AND role='leader'
      AND ${newLeaderIsMember}`, [teamId, req.user.id, teamId, newLeader]],
    [`UPDATE team_members SET role='leader' WHERE team_id=? AND user_id=?
      AND NOT EXISTS (SELECT 1 FROM team_members WHERE team_id=? AND role='leader')`, [teamId, newLeader, teamId]],
  ]));
  if (!promoted) throw new HttpError(404, 'Target user is not a team member');
  res.json({ message: 'Leadership transferred' });
}));

router.patch('/:teamId', auth, teamRole, wrap(async (req, res) => {
  if (req.teamRole !== 'leader') return res.status(403).json({ error: 'Only the team leader can change this setting' });
  const { teamId } = req.params;
  const inviteOnly = req.body.invite_only;
  if (typeof inviteOnly !== 'boolean') throw new HttpError(400, 'invite_only must be true or false');
  const leads = [teamId, req.user.id, 'leader'];
  // Until now everybody could read the code, so closing the team also replaces it.
  if (inviteOnly) await withCode(secretCode, (code) => batch([
    [`INSERT INTO private_codes (team_id, code) SELECT id, ? FROM teams WHERE id=? AND ${STILL_HAS_ROLE}
      ON CONFLICT(team_id) DO NOTHING`, [code, teamId, ...leads]],
    ['UPDATE teams SET invite_code=? WHERE id=? AND EXISTS (SELECT 1 FROM private_codes WHERE team_id=?)',
      [placeholder(teamId), teamId, teamId]],
  ]));
  // Opening it makes the current code public.
  else await batch([
    [`UPDATE teams SET invite_code=(SELECT code FROM private_codes WHERE team_id=?)
      WHERE id=? AND EXISTS (SELECT 1 FROM private_codes WHERE team_id=?) AND ${STILL_HAS_ROLE}`, [teamId, teamId, teamId, ...leads]],
    [`DELETE FROM private_codes WHERE team_id=? AND ${STILL_HAS_ROLE}`, [teamId, ...leads]],
  ]);

  const team = await findTeam(teamId, req.user.id);
  if (team?.invite_only !== inviteOnly) throw new HttpError(409, CHANGED_MEANWHILE);
  res.json({ team });
}));

router.delete('/:teamId', auth, teamRole, wrap(async (req, res) => {
  if (req.teamRole !== 'leader') return res.status(403).json({ error: 'Only the team leader can delete the team' });
  const { teamId } = req.params;
  const leads = [teamId, req.user.id, 'leader'];
  const [, , deleted] = await batch([
    [`DELETE FROM private_codes WHERE team_id=? AND ${STILL_HAS_ROLE}`, [teamId, ...leads]],
    [`DELETE FROM tasks WHERE team_id=? AND ${STILL_HAS_ROLE}`, [teamId, ...leads]],
    [`DELETE FROM teams WHERE id=? AND ${STILL_HAS_ROLE}`, [teamId, ...leads]],
    ['DELETE FROM team_members WHERE team_id=? AND NOT EXISTS (SELECT 1 FROM teams WHERE id=?)', [teamId, teamId]],
  ]);
  if (!deleted) throw new HttpError(409, CHANGED_MEANWHILE);
  res.json({ message: 'Team deleted' });
}));

router.patch('/:teamId/members/:userId/role', auth, teamRole, wrap(async (req, res) => {
  const { teamId, userId } = req.params;
  const { role } = req.body;
  if (!['moderator', 'member'].includes(role)) return res.status(400).json({ error: 'role must be moderator or member' });
  if (req.teamRole !== 'leader') return res.status(403).json({ error: 'Only the leader can change roles' });
  if (userId === req.user.id) return res.status(400).json({ error: 'Cannot change your own role' });
  if (!(await query('SELECT 1 FROM team_members WHERE team_id=? AND user_id=?', [teamId, userId])).length)
    return res.status(404).json({ error: 'Member not found' });
  const leads = [teamId, req.user.id, 'leader'];
  const [changed] = (await withCode(secretCode, (code) => batch([
    ...(role === 'member' ? [renewCode(code, teamId, `${STILL_HAS_ROLE} AND ${STILL_HAS_ROLE}`, [teamId, userId, 'moderator', ...leads])] : []),
    [`UPDATE team_members SET role=? WHERE team_id=? AND user_id=? AND role != 'leader' AND ${STILL_HAS_ROLE}`, [role, teamId, userId, ...leads]],
  ]))).slice(-1);
  if (!changed) throw new HttpError(409, CHANGED_MEANWHILE);
  res.json({ message: `Role updated to ${role}` });
}));

router.delete('/:teamId/members/:userId', auth, teamRole, wrap(async (req, res) => {
  const { teamId, userId } = req.params;
  if (userId === req.user.id) return res.status(400).json({ error: 'Use the leave endpoint to leave' });
  if (req.teamRole === 'member') return res.status(403).json({ error: 'Insufficient permissions' });
  const [target] = await query('SELECT role FROM team_members WHERE team_id=? AND user_id=?', [teamId, userId]);
  if (!target) return res.status(404).json({ error: 'Member not found' });
  if (req.teamRole === 'moderator' && target.role !== 'member')
    return res.status(403).json({ error: 'Moderators can only kick regular members' });
  const actor = [teamId, req.user.id, req.teamRole];
  // Whoever is removed came in with the code, and could walk straight back in with it.
  const [, removed] = await withCode(secretCode, (code) => batch([
    renewCode(code, teamId, `${STILL_HAS_ROLE} AND ${STILL_HAS_ROLE}`, [teamId, userId, target.role, ...actor]),
    [`DELETE FROM team_members WHERE team_id=? AND user_id=? AND role=? AND ${STILL_HAS_ROLE}`, [teamId, userId, target.role, ...actor]],
  ]));
  if (!removed) throw new HttpError(409, CHANGED_MEANWHILE);
  res.json({ message: 'Member removed' });
}));

export default router;

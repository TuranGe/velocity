import { Router } from 'express';
import { randomInt, randomUUID } from 'crypto';
import { batch, isConstraintError, query, run } from '../db.js';
import { HttpError, integer, oneOf, text, wrap } from '../http.js';
import { auth, teamRole } from '../middleware.js';

const router = Router();

const TEAM_CATEGORIES = ['general', 'productivity', 'study', 'work', 'gaming', 'social'];
const MAX_TEAMS_CREATED = 3;
const MAX_TEAMS_JOINED = 10;
// The role checked before a write may be gone by the time it runs, for example after
// a transfer. This repeats the check inside the write. Arguments: team, user, role.
const STILL_HAS_ROLE = 'EXISTS (SELECT 1 FROM team_members WHERE team_id=? AND user_id=? AND role=?)';
const CHANGED_MEANWHILE = 'The team has just changed, please reload and try again';
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

/** Members of the given teams, grouped by team id, in one query. */
async function membersOf(teamIds, order) {
  const byTeam = new Map(teamIds.map((id) => [id, []]));
  if (!teamIds.length) return byTeam;
  const rows = await query(`
    SELECT tm.team_id, u.id, u.username, u.profile_image, tm.role,
           (SELECT COUNT(*) FROM sessions s WHERE s.user_id=u.id) as sessions
    FROM team_members tm JOIN users u ON u.id=tm.user_id
    WHERE tm.team_id IN (${teamIds.map(() => '?').join(',')})
    ORDER BY ${order}
  `, teamIds);
  for (const { team_id, ...member } of rows) byTeam.get(team_id).push(member);
  return byTeam;
}

router.get('/', wrap(async (req, res) => {
  const category = oneOf(req.query.category, 'category', TEAM_CATEGORIES);
  const limit = integer(req.query.limit, 'limit', { min: 1, max: 100, fallback: 100 });
  const offset = integer(req.query.offset, 'offset', { min: 0, max: 100000, fallback: 0 });
  const teams = await query(`
    SELECT t.*, COUNT(tm.user_id) as member_count, u.username as creator_name
    FROM teams t
    LEFT JOIN team_members tm ON tm.team_id=t.id
    LEFT JOIN users u ON u.id=t.created_by
    ${category ? 'WHERE t.category=?' : ''} GROUP BY t.id
    ORDER BY member_count DESC, t.created_at DESC, t.id
    LIMIT ? OFFSET ?
  `, [...(category ? [category] : []), limit, offset]);
  const members = await membersOf(teams.map((t) => t.id), 'sessions DESC');
  res.json({ teams: teams.map((team) => ({ ...team, members: members.get(team.id) })) });
}));

router.get('/:teamId', wrap(async (req, res) => {
  const [team] = await query('SELECT * FROM teams WHERE id=?', [req.params.teamId]);
  if (!team) return res.status(404).json({ error: 'Team not found' });
  const members = (await membersOf([team.id],
    "CASE tm.role WHEN 'leader' THEN 0 WHEN 'moderator' THEN 1 ELSE 2 END, sessions DESC")).get(team.id);
  res.json({ team: { ...team, member_count: members.length, members } });
}));

router.post('/', auth, wrap(async (req, res) => {
  const name = text(req.body.name, 'name', { max: 40 });
  const category = oneOf(req.body.category, 'category', TEAM_CATEGORIES, 'general');
  const color = text(req.body.color, 'color', { max: 7, optional: true }) ?? '#f97316';
  // The color ends up in a style attribute, so nothing but a hex value may pass.
  if (!/^#[0-9a-f]{6}$/i.test(color)) throw new HttpError(400, 'color must look like #f97316');

  const userId = req.user.id;
  const id = randomUUID();
  const code = name.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5)
    + Array.from({ length: 5 }, () => CODE_CHARS[randomInt(CODE_CHARS.length)]).join('');

  let created;
  try {
    [created] = await batch([
      [`INSERT INTO teams (id, name, color, category, invite_code, created_by) SELECT ?,?,?,?,?,?
        WHERE (SELECT COUNT(*) FROM teams WHERE created_by=?) < ?
          AND (SELECT COUNT(*) FROM team_members WHERE user_id=?) < ?`,
        [id, name, color, category, code, userId, userId, MAX_TEAMS_CREATED, userId, MAX_TEAMS_JOINED]],
      ["INSERT INTO team_members (team_id, user_id, role) SELECT id, created_by, 'leader' FROM teams WHERE id=?", [id]],
    ]);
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
  res.json({ team: (await query('SELECT * FROM teams WHERE id=?', [id]))[0], invite_code: code });
}));

router.post('/join', auth, wrap(async (req, res) => {
  const code = text(req.body.invite_code, 'invite_code', { max: 40 }).toUpperCase();
  const [team] = await query('SELECT * FROM teams WHERE invite_code=?', [code]);
  if (!team) return res.status(404).json({ error: 'Invalid invite code' });

  let joined;
  try {
    joined = await run(
      `INSERT INTO team_members (team_id, user_id, role) SELECT ?,?,'member'
       WHERE (SELECT COUNT(*) FROM team_members WHERE user_id=?) < ?`,
      [team.id, req.user.id, req.user.id, MAX_TEAMS_JOINED]
    );
  } catch (e) {
    if (isConstraintError(e, 'team_members')) throw new HttpError(409, 'Already a member of this team');
    throw e;
  }
  if (!joined) throw new HttpError(403, `You can only join up to ${MAX_TEAMS_JOINED} teams`);
  res.json({ team, message: 'Joined team' });
}));

router.delete('/:teamId/leave', auth, teamRole, wrap(async (req, res) => {
  const { teamId } = req.params;
  const userId = req.user.id;
  if (req.teamRole !== 'leader') {
    const left = await run("DELETE FROM team_members WHERE team_id=? AND user_id=? AND role != 'leader'", [teamId, userId]);
    if (!left) throw new HttpError(409, CHANGED_MEANWHILE);
    return res.json({ message: 'Left team' });
  }
  // A leader can only leave an otherwise empty team, which then goes away with them.
  const alone = 'NOT EXISTS (SELECT 1 FROM team_members WHERE team_id=? AND user_id!=?)';
  const [, , deleted] = await batch([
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
  const [, promoted] = await batch([
    [`UPDATE team_members SET role='member' WHERE team_id=? AND user_id=? AND role='leader'
      AND EXISTS (SELECT 1 FROM team_members WHERE team_id=? AND user_id=?)`, [teamId, req.user.id, teamId, newLeader]],
    [`UPDATE team_members SET role='leader' WHERE team_id=? AND user_id=?
      AND NOT EXISTS (SELECT 1 FROM team_members WHERE team_id=? AND role='leader')`, [teamId, newLeader, teamId]],
  ]);
  if (!promoted) throw new HttpError(404, 'Target user is not a team member');
  res.json({ message: 'Leadership transferred' });
}));

router.delete('/:teamId', auth, teamRole, wrap(async (req, res) => {
  if (req.teamRole !== 'leader') return res.status(403).json({ error: 'Only the team leader can delete the team' });
  const { teamId } = req.params;
  const leads = [teamId, req.user.id, 'leader'];
  const [, deleted] = await batch([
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
  const changed = await run(
    `UPDATE team_members SET role=? WHERE team_id=? AND user_id=? AND role != 'leader' AND ${STILL_HAS_ROLE}`,
    [role, teamId, userId, teamId, req.user.id, 'leader']
  );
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
  const removed = await run(
    `DELETE FROM team_members WHERE team_id=? AND user_id=? AND role=? AND ${STILL_HAS_ROLE}`,
    [teamId, userId, target.role, teamId, req.user.id, req.teamRole]
  );
  if (!removed) throw new HttpError(409, CHANGED_MEANWHILE);
  res.json({ message: 'Member removed' });
}));

export default router;

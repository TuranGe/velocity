import { Router } from 'express';
import { randomUUID } from 'crypto';
import { query, run } from '../db.js';
import { oneOf, text, wrap } from '../http.js';
import { auth, teamRole } from '../middleware.js';

const router = Router();

const MAX_TASK_TEXT = 200;
// The column is called "pomodoros", but the app stores minutes in it (up to 8 hours).
const MAX_MINUTES = 480;
const TYPES = ['personal', 'team'];

router.get('/', auth, wrap(async (req, res) => {
  const type = oneOf(req.query.type, 'type', TYPES);
  const teamId = text(req.query.team_id, 'team_id', { max: 64, optional: true });
  let sql = 'SELECT * FROM tasks WHERE user_id=?';
  const params = [req.user.id];
  if (type) { sql += ' AND type=?'; params.push(type); }
  if (teamId) { sql += ' AND team_id=?'; params.push(teamId); }
  sql += ' ORDER BY created_at DESC';
  res.json({ tasks: await query(sql, params) });
}));

router.post('/', auth, wrap(async (req, res) => {
  const taskText = text(req.body.text, 'text', { max: 5000 }).slice(0, MAX_TASK_TEXT);
  const type = oneOf(req.body.type, 'type', TYPES, 'personal');
  const teamId = text(req.body.team_id, 'team_id', { max: 64, optional: true }) ?? null;
  const minutes = Math.max(1, Math.min(MAX_MINUTES, Math.round(Number(req.body.pomodoros ?? 1)) || 1));

  const id = randomUUID();
  const added = await run(
    `INSERT INTO tasks (id, user_id, team_id, text, type, pomodoros) SELECT ?,?,?,?,?,?
     WHERE ? IS NULL OR EXISTS (SELECT 1 FROM team_members WHERE team_id=? AND user_id=?)`,
    [id, req.user.id, teamId, taskText, type, minutes, teamId, teamId, req.user.id]
  );
  if (!added) return res.status(403).json({ error: 'Not a team member' });
  res.json({ task: (await query('SELECT * FROM tasks WHERE id=?', [id]))[0] });
}));

/** Loads the task and checks that it belongs to the signed-in user. */
const ownTask = wrap(async (req, res, next) => {
  const [task] = await query('SELECT id, user_id FROM tasks WHERE id=?', [req.params.id]);
  if (!task) return res.status(404).json({ error: 'Task not found' });
  if (task.user_id !== req.user.id) return res.status(403).json({ error: 'Forbidden' });
  next();
});

router.patch('/:id', auth, ownTask, wrap(async (req, res) => {
  const { done, spent } = req.body;
  const taskText = text(req.body.text, 'text', { min: 0, max: 5000, optional: true });
  const sets = [];
  const params = [];
  if (typeof done === 'boolean') {
    sets.push('done=?', 'done_at=?');
    params.push(done ? 1 : 0, done ? Math.floor(Date.now() / 1000) : null);
  }
  if (typeof spent === 'number' && Number.isFinite(spent) && spent >= 0) {
    sets.push('spent=?');
    params.push(Math.min(Math.round(spent), 99999));
  }
  if (taskText) {
    sets.push('text=?');
    params.push(taskText.slice(0, MAX_TASK_TEXT));
  }
  if (sets.length) await run(`UPDATE tasks SET ${sets.join(', ')} WHERE id=?`, [...params, req.params.id]);
  res.json({ task: (await query('SELECT * FROM tasks WHERE id=?', [req.params.id]))[0] });
}));

router.delete('/:id', auth, ownTask, wrap(async (req, res) => {
  await run('DELETE FROM tasks WHERE id=?', [req.params.id]);
  res.json({ message: 'Deleted' });
}));

// Team tasks
router.get('/team/:teamId', auth, teamRole, wrap(async (req, res) => {
  const tasks = await query(
    'SELECT t.*, u.username, u.profile_image FROM tasks t JOIN users u ON u.id=t.user_id WHERE t.team_id=? ORDER BY t.created_at DESC',
    [req.params.teamId]
  );
  res.json({ tasks });
}));

export default router;

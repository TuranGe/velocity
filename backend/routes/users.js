import { Router } from 'express';
import { query } from '../db.js';
import { wrap } from '../http.js';
import { IS_FOCUS } from '../modes.js';

const router = Router();

// Public profile
router.get('/:username/profile', wrap(async (req, res) => {
  const [user] = await query(
    'SELECT id,username,profile_image,bio,provider,discord_id,created_at FROM users WHERE username=?',
    [req.params.username.toLowerCase()]
  );
  if (!user) return res.status(404).json({ error: 'User not found' });
  const [[stats], recentSessions, teams] = await Promise.all([
    query(`SELECT COUNT(*) as total_sessions, COALESCE(SUM(duration),0) as total_seconds FROM sessions WHERE user_id=? AND ${IS_FOCUS}`, [user.id]),
    query('SELECT mode,duration,completed_at FROM sessions WHERE user_id=? ORDER BY completed_at DESC LIMIT 5', [user.id]),
    query('SELECT t.id,t.name,t.color,t.category FROM teams t JOIN team_members tm ON tm.team_id=t.id WHERE tm.user_id=?', [user.id]),
  ]);
  res.json({ user, stats, recentSessions, teams });
}));

export const avatarRoutes = Router();

avatarRoutes.get('/:userId/avatar', wrap(async (req, res) => {
  const [avatar] = await query('SELECT mime, data FROM user_avatars WHERE user_id=?', [req.params.userId]);
  if (!avatar) return res.status(404).json({ error: 'Not found' });
  // The address changes with every upload, so browsers may keep the image.
  res.set('Cache-Control', 'public, max-age=604800, s-maxage=86400, immutable');
  res.type(avatar.mime).send(Buffer.from(avatar.data));
}));

export default router;

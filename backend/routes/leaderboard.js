import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { query } from '../db.js';
import { integer, oneOf, text, wrap } from '../http.js';
import { IS_FOCUS } from '../modes.js';

const router = Router();

// 60 req / min per IP (tab switching can be fast)
router.use(rateLimit({
  windowMs: 60 * 1000,
  max: 60,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many leaderboard requests, slow down.' },
}));

const DAYS = { week: 7, month: 30 };

router.get('/', wrap(async (req, res) => {
  const period = oneOf(req.query.period, 'period', ['week', 'month', 'alltime'], 'alltime');
  const limit = integer(req.query.limit, 'limit', { min: 1, max: 100, fallback: 15 });
  const offset = integer(req.query.offset, 'offset', { min: 0, max: 10000, fallback: 0 });
  const search = text(req.query.search, 'search', { min: 0, max: 40, optional: true })?.toLowerCase();
  const since = DAYS[period] ? Math.floor(Date.now() / 1000) - DAYS[period] * 86400 : 0;

  // Ranks are worked out over everyone with a focus session, before searching or paging.
  const ranked = `
    SELECT u.id, u.username, u.profile_image, s.sessions, s.total_seconds,
           ROW_NUMBER() OVER (ORDER BY s.sessions DESC, s.total_seconds DESC, u.id) AS rank
    FROM users u JOIN (
      SELECT user_id, COUNT(*) AS sessions, SUM(duration) AS total_seconds
      FROM sessions WHERE completed_at > ? AND ${IS_FOCUS} GROUP BY user_id
    ) s ON s.user_id = u.id`;

  if (!search) {
    const leaderboard = await query(`${ranked} ORDER BY rank LIMIT ? OFFSET ?`, [since, limit, offset]);
    return res.json({ leaderboard, context: [] });
  }

  // A search also finds people without focus sessions; they just have no rank.
  const pattern = `%${search.replace(/[\\%_]/g, '\\$&')}%`;
  const leaderboard = await query(
    `SELECT u.id, u.username, u.profile_image, COALESCE(r.sessions,0) AS sessions,
            COALESCE(r.total_seconds,0) AS total_seconds, r.rank
     FROM users u LEFT JOIN (${ranked}) r ON r.id = u.id
     WHERE u.username LIKE ? ESCAPE '\\'
     ORDER BY sessions DESC, r.rank LIMIT ? OFFSET ?`,
    [since, pattern, limit, offset]
  );

  // The two people above and below the best match.
  const match = leaderboard.find((r) => r.rank);
  const context = match
    ? (await query(`SELECT * FROM (${ranked}) WHERE rank BETWEEN ? AND ? ORDER BY rank`, [since, match.rank - 2, match.rank + 2]))
      .map((r) => ({ ...r, isMatch: r.id === match.id }))
    : [];
  res.json({ leaderboard, context });
}));

export default router;

import { Router } from 'express';
import { randomUUID } from 'crypto';
import { query, run } from '../db.js';
import { integer, wrap } from '../http.js';
import { auth } from '../middleware.js';
import { IS_FOCUS, MODES } from '../modes.js';

const router = Router();

const DAY = 86400;
const MIN_DURATION = 10;    // seconds — ignore accidental sub-10s saves
const MAX_DURATION = 7200;  // 2 hours — hard cap to prevent inflation

router.post('/', auth, wrap(async (req, res) => {
  const { mode = 'focus', duration } = req.body;

  // Validate mode
  const safeMode = MODES.includes(mode) ? mode : 'focus';

  // Validate duration — reject inflated/missing values outright
  const dur = typeof duration === 'number' ? duration : NaN;
  if (!Number.isFinite(dur) || dur < MIN_DURATION || dur > MAX_DURATION)
    return res.status(400).json({
      error: `duration must be between ${MIN_DURATION} and ${MAX_DURATION} seconds`,
    });

  const id = randomUUID();
  await run('INSERT INTO sessions (id, user_id, mode, duration) VALUES (?,?,?,?)', [id, req.user.id, safeMode, Math.floor(dur)]);
  res.json({ id, message: 'Session recorded' });
}));

router.get('/me', auth, wrap(async (req, res) => {
  const limit = integer(req.query.limit, 'limit', { min: 1, max: 200, fallback: 50 });
  const offset = integer(req.query.offset, 'offset', { min: 0, max: 100000, fallback: 0 });
  const now = Math.floor(Date.now() / 1000);

  const [sessions, [stats], days] = await Promise.all([
    query('SELECT * FROM sessions WHERE user_id=? ORDER BY completed_at DESC LIMIT ? OFFSET ?', [req.user.id, limit, offset]),
    query(
      `SELECT COUNT(*) as total_sessions, COALESCE(SUM(duration),0) as total_seconds,
       COUNT(CASE WHEN mode='focus' THEN 1 END) as focus_sessions
       FROM sessions WHERE user_id=? AND ${IS_FOCUS}`,
      [req.user.id]
    ),
    // One row per active day of the past year, counted in 24-hour steps back from now.
    query(
      `SELECT CAST((? - completed_at) / ${DAY} AS INTEGER) as ago, COUNT(*) as sessions, SUM(duration) as total_seconds
       FROM sessions WHERE user_id=? AND completed_at <= ? AND completed_at > ? AND ${IS_FOCUS} GROUP BY ago`,
      [now, req.user.id, now, now - 366 * DAY]
    ),
  ]);
  const byAge = new Map(days.map((d) => [d.ago, d]));

  // Daily breakdown — last 7 days (rolling window, oldest first)
  const daily = Array.from({ length: 7 }, (_, day) => {
    const row = byAge.get(6 - day);
    return { day, sessions: row?.sessions ?? 0, total_seconds: row?.total_seconds ?? 0 };
  });

  // Current streak (consecutive days with ≥1 focus session, counting backwards from today)
  let currentStreak = 0;
  while (byAge.has(currentStreak)) currentStreak++;

  res.json({ sessions, stats, daily, currentStreak });
}));

// Previous calendar week (Mon-Sun) — used by Monday recap modal/card
router.get('/last-week', auth, wrap(async (req, res) => {
  const now = new Date();
  const daysSinceMonday = (now.getUTCDay() + 6) % 7;
  const weekEnd = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - daysSinceMonday) / 1000;
  const weekStart = weekEnd - 7 * DAY;

  const [days, [tasks]] = await Promise.all([
    query(
      `SELECT CAST((completed_at - ?) / ${DAY} AS INTEGER) as day, COUNT(*) as sessions, SUM(duration) as total_seconds
       FROM sessions WHERE user_id=? AND completed_at >= ? AND completed_at < ? AND ${IS_FOCUS} GROUP BY day`,
      [weekStart, req.user.id, weekStart, weekEnd]
    ),
    query('SELECT COUNT(*) as c FROM tasks WHERE user_id=? AND done=1 AND done_at >= ? AND done_at < ?', [req.user.id, weekStart, weekEnd]),
  ]);

  const daily = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((label, i) => {
    const row = days.find((d) => d.day === i);
    return { label, sessions: row?.sessions ?? 0, total_seconds: row?.total_seconds ?? 0 };
  });
  const sum = (key) => daily.reduce((total, d) => total + d[key], 0);

  let streak = 0;
  for (let i = 6; i >= 0 && daily[i].sessions > 0; i--) streak++;

  res.json({
    weekStart, weekEnd,
    stats: { total_sessions: sum('sessions'), total_seconds: sum('total_seconds') },
    daily, tasksCompleted: tasks.c, streak,
  });
}));

export default router;

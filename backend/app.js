// Builds the Express app. Importing this file opens no port and writes nothing,
// so the same app runs locally (server.js) and as a Vercel Function (api/index.js).
import express from 'express';
import helmet from 'helmet';
import { rateLimit } from 'express-rate-limit';
import { config } from './config.js';
import { isConstraintError, query } from './db.js';
import { HttpError, wrap } from './http.js';

import authRoutes from './routes/auth.js';
import discordRoutes from './routes/discord.js';
import userRoutes, { avatarRoutes } from './routes/users.js';
import sessionRoutes from './routes/sessions.js';
import taskRoutes from './routes/tasks.js';
import teamRoutes from './routes/teams.js';
import leaderboardRoutes from './routes/leaderboard.js';

const app = express();

// Vercel overwrites X-Forwarded-For with the real client address. Elsewhere the
// header could be forged, so it is ignored.
app.set('trust proxy', config.onVercel ? 1 : false);

app.use(helmet());

// Images are public and cached, and one page can show many of them,
// so they don't count towards the request limit below.
app.use('/api/users', avatarRoutes);

// ─── Rate limiting ────────────────────────────────────────────
// Per instance, against accidental floods. Sign-in has its own shared limit.
app.use(rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 600,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many requests, please try again later.' },
}));

// ─── Body parsing ────────────────────────────────────────────
// Only the profile update carries an image, already resized by the browser.
const jsonSmall = express.json({ limit: '32kb' });
const jsonLarge = express.json({ limit: '300kb' });
app.use((req, res, next) =>
  (req.method === 'PATCH' && req.path === '/api/auth/me' ? jsonLarge : jsonSmall)(req, res, next));
// A body of `null` or a list would break the destructuring in the routes.
app.use((req, res, next) => {
  if (typeof req.body !== 'object' || req.body === null || Array.isArray(req.body)) req.body = {};
  next();
});

// API answers depend on the signed-in user, so no cache may keep them.
app.use('/api', (req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });

// ─── Routes ──────────────────────────────────────────────────
app.use('/api/auth/discord', discordRoutes);
app.use('/api/auth', authRoutes);
app.use('/api/users', userRoutes);
app.use('/api/sessions', sessionRoutes);
app.use('/api/tasks', taskRoutes);
app.use('/api/teams', teamRoutes);
app.use('/api/leaderboard', leaderboardRoutes);

// ─── Discord Presence Proxy ──────────────────────────────────
// The bot sees everyone on its server. Only people who connected Discord to
// Velocity themselves are shown here.
app.get('/api/discord/presence/:discordId', wrap(async (req, res) => {
  const { discordId } = req.params;
  if (!/^\d{15,20}$/.test(discordId)) return res.status(400).json({ error: 'Invalid Discord ID' });
  if (!config.bot) return res.json({ presence: null });
  if (!(await query('SELECT 1 FROM users WHERE discord_id=?', [discordId])).length) return res.json({ presence: null });
  try {
    const botRes = await fetch(`${config.bot.url}/presence/${discordId}`, {
      headers: { 'x-bot-secret': config.bot.secret },
      signal: AbortSignal.timeout(3000),
    });
    if (!botRes.ok) return res.json({ presence: null });
    const data = await botRes.json();
    res.json({ presence: data.presence || null });
  } catch {
    res.json({ presence: null });
  }
}));

// ─── Health ──────────────────────────────────────────────────
app.get('/api/health', (_, res) => res.json({ ok: true, version: '2.0', time: new Date().toISOString() }));

app.use((req, res) => res.status(404).json({ error: 'Not found' }));

// ─── Error handling ──────────────────────────────────────────
app.use((err, req, res, next) => {
  if (res.headersSent) return next(err);
  // Raised on purpose by a route, with a message meant for the user.
  if (err instanceof HttpError) return res.status(err.status).json({ error: err.message, code: err.code });
  if (err.type === 'entity.too.large') return res.status(413).json({ error: 'Request is too large' });
  if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Invalid JSON' });
  // Other problems with the request itself, such as a broken address or encoding.
  if (err.status >= 400 && err.status < 500) return res.status(err.status).json({ error: 'Bad request' });
  if (isConstraintError(err)) return res.status(409).json({ error: 'This conflicts with existing data' });

  console.error('[API error]', err);
  if (err.name?.startsWith('Libsql')) return res.status(503).json({ error: 'The database is not available right now' });
  res.status(500).json({ error: 'Internal server error' });
});

export default app;

import { createHmac } from 'crypto';
import jwt from 'jsonwebtoken';
import { rateLimit } from 'express-rate-limit';
import { config } from './config.js';
import { query, run } from './db.js';
import { wrap } from './http.js';

const SECRET = config.jwtSecret;
const ALGORITHM = 'HS256';
// Sessions from before version 2 could be started without proving who you are,
// so tokens without this mark are no longer accepted.
const ISSUER = 'velocity/2';

// Access token: short-lived (7 days). Refresh token: long-lived (30 days),
// stored only in the response so the client can persist it.
export function signToken(user) {
  if (!user?.id) throw new Error('Cannot sign token: user not found');
  return jwt.sign({ id: user.id, username: user.username }, SECRET, { expiresIn: '7d', algorithm: ALGORITHM, issuer: ISSUER });
}

export function signRefreshToken(user) {
  if (!user?.id) throw new Error('Cannot sign refresh token: user not found');
  return jwt.sign({ id: user.id, type: 'refresh' }, SECRET, { expiresIn: '30d', algorithm: ALGORITHM, issuer: ISSUER });
}

/** Returns the payload of a valid token of the given type, otherwise null. */
export function verifyToken(token, type) {
  try {
    const payload = jwt.verify(token, SECRET, { algorithms: [ALGORITHM], issuer: ISSUER });
    return payload.type === type ? payload : null;
  } catch {
    return null;
  }
}

function bearerUser(req) {
  const h = req.headers.authorization;
  return h?.startsWith('Bearer ') ? verifyToken(h.slice(7), undefined) : null;
}

export function auth(req, res, next) {
  req.user = bearerUser(req);
  if (!req.user) return res.status(401).json({ error: 'Unauthorized' });
  next();
}

/**
 * Guests are welcome, but a token that is sent has to be valid. An expired one is
 * answered with 401, so the app renews it instead of showing what a guest would see.
 */
export function guestOrAuth(req, res, next) {
  if (!req.headers.authorization) return next();
  auth(req, res, next);
}

export function optionalAuth(req, res, next) {
  req.user = bearerUser(req) ?? undefined;
  next();
}

export const teamRole = wrap(async (req, res, next) => {
  const [member] = await query('SELECT role FROM team_members WHERE team_id=? AND user_id=?', [req.params.teamId, req.user.id]);
  if (!member) return res.status(403).json({ error: 'Not a team member' });
  req.teamRole = member.role;
  next();
});

export function cleanUsername(u) {
  return u.trim().toLowerCase().replace(/[^a-z0-9._-]/g, '');
}

// Function instances don't share memory, so the limits that guard passwords are
// counted in the database. IP addresses are stored only as a keyed hash.
class DatabaseStore {
  localKeys = false;
  constructor(prefix) { this.prefix = prefix; }
  init(options) { this.windowMs = options.windowMs; }
  #key(key) { return `${this.prefix}:${createHmac('sha256', SECRET).update(key).digest('hex').slice(0, 32)}`; }

  async increment(key) {
    const now = Date.now();
    if (Math.random() < 0.01) await run('DELETE FROM rate_limits WHERE reset_at <= ?', [now]);
    const [row] = await query(
      `INSERT INTO rate_limits (key, hits, reset_at) VALUES (?, 1, ?)
       ON CONFLICT(key) DO UPDATE SET
         hits     = CASE WHEN reset_at <= ? THEN 1 ELSE hits + 1 END,
         reset_at = CASE WHEN reset_at <= ? THEN excluded.reset_at ELSE reset_at END
       RETURNING hits, reset_at`,
      [this.#key(key), now + this.windowMs, now, now]
    );
    return { totalHits: row.hits, resetTime: new Date(row.reset_at) };
  }
  async decrement(key) { await run('UPDATE rate_limits SET hits = hits - 1 WHERE key=? AND hits > 0', [this.#key(key)]); }
  async resetKey(key) { await run('DELETE FROM rate_limits WHERE key=?', [this.#key(key)]); }
}

// Sign-in endpoints only: 20 requests / 15 min per IP (brute-force protection).
export const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: config.authRateLimit,
  standardHeaders: true,
  legacyHeaders: false,
  store: new DatabaseStore('auth'),
  message: { error: 'Too many auth attempts, please try again later.' },
});

import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { randomUUID } from 'crypto';
import { batch, isConstraintError, query, run } from '../db.js';
import { HttpError, text, wrap } from '../http.js';
import { auth, authLimiter, cleanUsername, signRefreshToken, signToken, verifyToken } from '../middleware.js';
import { isAllowedImageUrl, parseAvatar, saveAvatarStatements } from '../avatars.js';

const router = Router();

const USER_COLUMNS = 'id,username,email,profile_image,bio,provider,discord_id,created_at';
const MAX_PASSWORD_BYTES = 72; // bcrypt ignores everything after this

// Compared against when an account doesn't exist, so that the answer takes
// equally long and doesn't reveal which emails are registered.
const DUMMY_HASH = bcrypt.hashSync(randomUUID(), 10);

export async function findUser(id) {
  return (await query(`SELECT ${USER_COLUMNS} FROM users WHERE id=?`, [id]))[0];
}

export function sessionFor(user) {
  return { user, token: signToken(user), refreshToken: signRefreshToken(user) };
}

function checkUsername(value) {
  const name = cleanUsername(text(value, 'username', { max: 40 }));
  if (name.length < 2) throw new HttpError(400, 'Username too short (min 2 chars)');
  if (name.length > 20) throw new HttpError(400, 'Username too long (max 20 chars)');
  return name;
}

function checkPassword(value) {
  const password = text(value, 'password', { min: 6, max: MAX_PASSWORD_BYTES, trim: false });
  if (Buffer.byteLength(password) > MAX_PASSWORD_BYTES) throw new HttpError(400, 'password is too long');
  return password;
}

// Register with email+password
router.post('/register', authLimiter, wrap(async (req, res) => {
  const name = checkUsername(req.body.username);
  const email = text(req.body.email, 'email', { max: 254 }).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new HttpError(400, 'Invalid email address');
  const hash = await bcrypt.hash(checkPassword(req.body.password), 10);

  const id = randomUUID();
  try {
    await run('INSERT INTO users (id, username, email, password, provider) VALUES (?,?,?,?,?)', [id, name, email, hash, 'local']);
  } catch (e) {
    if (isConstraintError(e, 'users.username')) throw new HttpError(409, 'Username already taken');
    if (isConstraintError(e, 'users.email')) throw new HttpError(409, 'Email already registered');
    throw e;
  }
  res.json(sessionFor(await findUser(id)));
}));

// Login with email+password
router.post('/login', authLimiter, wrap(async (req, res) => {
  const email = text(req.body.email, 'email', { max: 254 }).toLowerCase();
  const password = text(req.body.password, 'password', { max: 1000, trim: false });

  const [found] = await query('SELECT id, password FROM users WHERE email=?', [email]);
  const ok = await bcrypt.compare(password, found?.password || DUMMY_HASH);
  if (!found?.password || !ok) return res.status(401).json({ error: 'Invalid credentials' });
  res.json(sessionFor(await findUser(found.id)));
}));

// Refresh access token using a valid refresh token
router.post('/refresh', wrap(async (req, res) => {
  const payload = verifyToken(text(req.body.refreshToken, 'refreshToken', { max: 2000 }), 'refresh');
  const user = payload && await findUser(payload.id);
  if (!user) return res.status(401).json({ error: 'Invalid or expired refresh token' });
  res.json(sessionFor(user));
}));

// Get current user
router.get('/me', auth, wrap(async (req, res) => {
  const user = await findUser(req.user.id);
  if (!user) return res.status(401).json({ error: 'User not found' });
  res.json({ user });
}));

// Update profile
router.patch('/me', auth, wrap(async (req, res) => {
  const { username, profile_image, bio, password, currentPassword } = req.body;
  const userId = req.user.id;
  const [current] = await query('SELECT password, profile_image FROM users WHERE id=?', [userId]);
  if (!current) return res.status(401).json({ error: 'User not found' });

  // Everything is checked first and then written together.
  const statements = [];
  const set = (column, value) => statements.push([`UPDATE users SET ${column}=? WHERE id=?`, [value, userId]]);

  if (username) set('username', checkUsername(username));
  if (bio !== undefined) set('bio', text(bio ?? '', 'bio', { min: 0, max: 500 }));

  if (profile_image !== undefined && profile_image !== current.profile_image) {
    if (!profile_image) {
      statements.push(['DELETE FROM user_avatars WHERE user_id=?', [userId]]);
      set('profile_image', null);
    } else if (typeof profile_image === 'string' && profile_image.startsWith('data:')) {
      statements.push(...saveAvatarStatements(userId, parseAvatar(profile_image)));
    } else if (typeof profile_image === 'string' && isAllowedImageUrl(profile_image)) {
      set('profile_image', profile_image);
    } else throw new HttpError(400, 'Invalid profile image URL');
  }

  if (password) {
    const next = checkPassword(password);
    if (current.password && !await bcrypt.compare(text(currentPassword, 'currentPassword', { max: 1000, trim: false }), current.password))
      return res.status(403).json({ error: 'Current password is incorrect' });
    set('password', await bcrypt.hash(next, 10));
  }

  try {
    if (statements.length) await batch(statements);
  } catch (e) {
    if (isConstraintError(e, 'users.username')) throw new HttpError(409, 'Username already taken');
    throw e;
  }
  const user = await findUser(userId);
  res.json({ user, token: signToken(user) });
}));

export default router;

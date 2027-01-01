// Sign in with Discord, and connect Discord to an existing account.
//
// The browser only ever passes on the one-time code. Who the person is comes
// from Discord itself, asked by this server. The state value ties the answer to
// the browser that started the flow, and works once.
import { Router } from 'express';
import { createHash, randomBytes, randomUUID } from 'crypto';
import { config } from '../config.js';
import { batch, isConstraintError, query, run } from '../db.js';
import { HttpError, text, wrap } from '../http.js';
import { auth, authLimiter, cleanUsername, optionalAuth } from '../middleware.js';
import { findUser, sessionFor } from './auth.js';

const router = Router();

const COOKIE = 'velocity_oauth';
const COOKIE_PATH = '/api/auth/discord';
const STATE_TTL_MS = 10 * 60 * 1000;

const sha256 = (value) => createHash('sha256').update(value).digest('hex');
const token = () => randomBytes(32).toString('base64url');

function readCookie(req) {
  const match = new RegExp(`(?:^|;\\s*)${COOKIE}=([A-Za-z0-9_-]+)`).exec(req.headers.cookie ?? '');
  return match?.[1] ?? '';
}

function cookieOptions() {
  return { httpOnly: true, secure: config.production, sameSite: 'lax', path: COOKIE_PATH };
}

async function start(res, purpose, userId) {
  if (!config.discord) throw new HttpError(404, 'Discord sign-in is not set up on this server');
  const state = token();
  const browser = token();
  const now = Date.now();
  await batch([
    ['DELETE FROM oauth_states WHERE expires_at <= ?', [now]],
    ['INSERT INTO oauth_states (state_hash, browser_hash, purpose, user_id, expires_at) VALUES (?,?,?,?,?)',
      [sha256(state), sha256(browser), purpose, userId, now + STATE_TTL_MS]],
  ]);
  res.cookie(COOKIE, browser, { ...cookieOptions(), maxAge: STATE_TTL_MS });
  res.json({
    url: `https://discord.com/oauth2/authorize?${new URLSearchParams({
      client_id: config.discord.clientId,
      redirect_uri: config.discord.redirectUri,
      response_type: 'code',
      scope: 'identify email',
      state,
    })}`,
  });
}

router.post('/start', authLimiter, wrap((req, res) => start(res, 'login', null)));
router.post('/link/start', auth, authLimiter, wrap((req, res) => start(res, 'link', req.user.id)));

/** Exchanges the code and returns the profile as Discord reports it. */
async function fetchDiscordProfile(code) {
  const failed = new HttpError(502, 'Discord could not confirm this sign-in, please try again');
  try {
    const signal = AbortSignal.timeout(8000);
    const tokenRes = await fetch('https://discord.com/api/oauth2/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: config.discord.clientId,
        client_secret: config.discord.clientSecret,
        code,
        grant_type: 'authorization_code',
        redirect_uri: config.discord.redirectUri,
      }),
      signal,
    });
    if (!tokenRes.ok) throw failed;
    const { access_token } = await tokenRes.json();
    const userRes = await fetch('https://discord.com/api/users/@me', { headers: { Authorization: `Bearer ${access_token}` }, signal });
    if (!userRes.ok) throw failed;
    const d = await userRes.json();
    if (!/^\d{15,20}$/.test(d.id)) throw failed;
    return {
      id: d.id,
      email: d.verified && d.email ? d.email.toLowerCase() : null,
      name: d.global_name || d.username || '',
      image: d.avatar ? `https://cdn.discordapp.com/avatars/${d.id}/${d.avatar}.png` : null,
    };
  } catch (e) {
    if (e !== failed) console.error('[Discord sign-in]', e.name);
    throw failed;
  }
}

const linkedUserId = async (discordId) =>
  (await query("SELECT user_id FROM oauth_accounts WHERE provider='discord' AND provider_user_id=?", [discordId]))[0]?.user_id;

async function signIn(profile) {
  const existing = await linkedUserId(profile.id);
  if (existing) {
    // Keep a Discord picture current, but never replace a photo the user chose.
    if (profile.image)
      await run(`UPDATE users SET profile_image=? WHERE id=? AND (profile_image IS NULL OR profile_image LIKE 'https://cdn.discordapp.com/%')`, [profile.image, existing]);
    return existing;
  }

  const base = cleanUsername(profile.name).slice(0, 15);
  const name = base.length >= 2 ? base : 'user';
  for (let attempt = 0; attempt < 5; attempt++) {
    const id = randomUUID();
    const username = attempt === 0 && name !== 'user' ? name : `${name}_${randomBytes(2).toString('hex')}`;
    try {
      await batch([
        ['INSERT INTO users (id, username, email, profile_image, provider, discord_id) VALUES (?,?,?,?,?,?)',
          [id, username, profile.email, profile.image, 'discord', profile.id]],
        ["INSERT INTO oauth_accounts (provider, provider_user_id, user_id) VALUES ('discord',?,?)", [profile.id, id]],
      ]);
      return id;
    } catch (e) {
      // Owning a mailbox on Discord is no proof of owning the account here, so they are never merged.
      if (isConstraintError(e, 'users.email'))
        throw new HttpError(409, 'This email already has an account. Sign in with your password, then connect Discord from your profile.');
      if (isConstraintError(e, 'oauth_accounts')) return linkedUserId(profile.id);
      if (!isConstraintError(e, 'users.username')) throw e;
    }
  }
  throw new HttpError(409, 'Could not find a free username, please try again');
}

async function link(profile, userId) {
  try {
    await batch([
      [`INSERT INTO oauth_accounts (provider, provider_user_id, user_id) VALUES ('discord',?,?)
        ON CONFLICT(user_id, provider) DO UPDATE SET provider_user_id=excluded.provider_user_id`, [profile.id, userId]],
      ['UPDATE users SET discord_id=? WHERE id=?', [profile.id, userId]],
    ]);
  } catch (e) {
    if (isConstraintError(e, 'oauth_accounts')) throw new HttpError(409, 'This Discord account is already linked to another user');
    throw e;
  }
}

router.post('/complete', authLimiter, optionalAuth, wrap(async (req, res) => {
  const code = text(req.body.code, 'code', { max: 500 });
  const state = text(req.body.state, 'state', { max: 200 });
  res.clearCookie(COOKIE, cookieOptions());
  if (!config.discord) throw new HttpError(404, 'Discord sign-in is not set up on this server');

  const [flow] = await query(
    'DELETE FROM oauth_states WHERE state_hash=? AND browser_hash=? AND expires_at > ? RETURNING purpose, user_id',
    [sha256(state), sha256(readCookie(req)), Date.now()]
  );
  if (!flow) throw new HttpError(400, 'This sign-in link has expired, please start again');
  if (flow.purpose === 'link' && flow.user_id !== req.user?.id)
    throw new HttpError(403, 'Sign in to your account again before connecting Discord');

  const profile = await fetchDiscordProfile(code);
  if (flow.purpose === 'link') await link(profile, flow.user_id);
  const userId = flow.purpose === 'link' ? flow.user_id : await signIn(profile);
  res.json({ purpose: flow.purpose, ...sessionFor(await findUser(userId)) });
}));

export default router;

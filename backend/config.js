// Single place where environment variables are read and checked.
// Entry points (server.js, scripts) load dotenv before importing this file.
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';

const BACKEND_DIR = dirname(fileURLToPath(import.meta.url));

// Values that are public in this repository, so they can never protect anything.
const PUBLIC_VALUES = new Set([
  'velocity-dev-secret-change-in-prod',
  'velocity-bot-secret',
  'your_secret_here',
  'your_shared_secret',
]);

const isPlaceholder = (v) => !v || PUBLIC_VALUES.has(v) || /_GOES_HERE$/.test(v);

export function loadConfig(env = process.env) {
  const problems = [];
  const onVercel = ['production', 'preview'].includes(env.VERCEL_ENV);
  const production = onVercel || env.NODE_ENV === 'production';
  const value = (name) => env[name]?.trim() || '';

  const jwtSecret = value('JWT_SECRET');
  if (!jwtSecret) problems.push('JWT_SECRET is not set.');
  else if (production && (isPlaceholder(jwtSecret) || jwtSecret.length < 32))
    problems.push('JWT_SECRET must be a private random value of at least 32 characters.');

  const url = value('TURSO_DATABASE_URL');
  const remote = /^(libsql|https|wss):\/\//.test(url);
  const authToken = value('TURSO_AUTH_TOKEN');
  if (production && !url) problems.push('TURSO_DATABASE_URL is not set.');
  // Function file systems are read-only and not shared, so a file database would lose data.
  if (onVercel && url && !remote) problems.push('TURSO_DATABASE_URL must be a remote libsql:// address on Vercel.');
  if (remote && !authToken) problems.push('TURSO_AUTH_TOKEN is not set.');

  if (problems.length)
    throw new Error(`Invalid configuration:\n${problems.map((p) => `  - ${p}`).join('\n')}`);

  const appOrigin = (value('APP_ORIGIN')
    || (value('VERCEL_PROJECT_PRODUCTION_URL') && `https://${value('VERCEL_PROJECT_PRODUCTION_URL')}`)
    || 'http://localhost:5173').replace(/\/+$/, '');

  const clientId = value('DISCORD_CLIENT_ID');
  const clientSecret = value('DISCORD_CLIENT_SECRET');
  const botUrl = value('BOT_API_URL').replace(/\/+$/, '');
  const botSecret = value('BOT_API_SECRET');

  return {
    production,
    onVercel,
    port: Number(value('PORT')) || 3717,
    jwtSecret,
    database: {
      url: url || `file:${join(BACKEND_DIR, 'velocity.db').replace(/\\/g, '/')}`,
      authToken: authToken || undefined,
      remote,
    },
    authRateLimit: Number(value('AUTH_RATE_LIMIT')) || 20,
    discord: isPlaceholder(clientId) || isPlaceholder(clientSecret) ? null : {
      clientId,
      clientSecret,
      redirectUri: value('DISCORD_REDIRECT') || `${appOrigin}/auth/discord`,
    },
    // The presence bot is optional. Without a private secret it stays off in production.
    bot: !botUrl || !botSecret || (production && isPlaceholder(botSecret)) ? null : { url: botUrl, secret: botSecret },
  };
}

export const config = loadConfig();

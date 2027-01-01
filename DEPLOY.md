# Deploying Velocity to Vercel

One Vercel project serves everything: the pages as static files, and the API as a
single function under `/api`. The data lives in a [Turso](https://turso.tech) database,
because a function can't keep files. The Discord presence bot is optional and runs
somewhere else (see the end).

## 1. Create the project

Import the repository on [vercel.com/new](https://vercel.com/new). Keep the root directory
as it is. Every build setting comes from `vercel.json`.

The first build stops with a list of missing settings. That is intended, continue with step 2.

## 2. Add the database

In the project, open **Storage → Create Database → Turso** and connect it to the project.
This adds `TURSO_DATABASE_URL` and `TURSO_AUTH_TOKEN` by itself.

The tables are created during each production build. Previews never change tables. If a
preview should not see live data, give the Preview environment its own database.

## 3. Add the settings

**Project Settings → Environment Variables**

| Name | Needed | Value |
|---|---|---|
| `JWT_SECRET` | yes | A new random value, see below |
| `DISCORD_CLIENT_ID` | for Discord sign-in | From the Discord Developer Portal |
| `DISCORD_CLIENT_SECRET` | for Discord sign-in | From the Discord Developer Portal |
| `APP_ORIGIN` | only for a custom setup | Defaults to `https://<production domain>` |
| `BOT_API_URL`, `BOT_API_SECRET` | for the presence bot | Address and shared secret of the bot |

Create the secret on your own computer, and don't reuse the one from your local `.env`:

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
```

Never put a secret in a variable that starts with `VITE_`. Those are sent to every visitor.

## 4. Allow the Discord redirect

In the Discord Developer Portal, under **OAuth2 → Redirects**, add
`https://<production domain>/auth/discord`. It has to match exactly. Discord sign-in works on
the production domain only, not on preview addresses.

## 5. Deploy and check

Redeploy, then look at:

- `/api/health` answers with `"ok": true`
- `/teams` and `/profile/<username>` open directly and after a reload
- Registering, signing out and signing in again works
- Discord sign-in works, and connecting Discord from the profile

## Bringing over local data

Older versions kept everything in `backend/velocity.db.json`. To copy it into an empty database:

```bash
npm run db:import skip-demo
```

This writes to the local database. To write to Turso, set `TURSO_DATABASE_URL` and
`TURSO_AUTH_TOKEN` in the terminal first. The old file is never changed.

Old Discord links can't sign in after the import, because older versions didn't check them.
If you know every account in the file, add `trust-discord-links`.

## The presence bot

`discord-bot/` holds a permanent connection to Discord, which a function can't do. Run it on
any always-on server and set `BOT_API_URL` and `BOT_API_SECRET` in Vercel. Without it, Velocity
works as usual, and profiles fall back to [Lanyard](https://github.com/Phineas/lanyard).
Use HTTPS for the bot's address, since the secret travels with every request.

## Good to know

- Sign-in attempts are limited to 20 per 15 minutes and address, counted in the database. The
  general request limit is counted per function instance, so it is only a rough brake. Vercel's
  firewall can add a stricter one.
- Changing `JWT_SECRET` signs everybody out.
- A version from before invite-only teams keeps their codes hidden, but can't create or open such
  teams, and doesn't renew a code when somebody is removed. After rolling back and forward again,
  renew the codes of teams that lost members: switch "Invite only" off and on.

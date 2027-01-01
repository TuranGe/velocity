# velocity

A minimal, distraction-free focus timer built for developers and students. The time you put in counts towards your tasks, your stats and, if you want company, your team.

[How it works](https://turange.vercel.app/projects/velocity) · [Report a bug](https://github.com/TuranGe/velocity/issues)

![The focus timer during a session](docs/timer.webp)

## What it does

- Runs Pomodoro sessions with short and long breaks.
- Links tasks to sessions. They complete themselves as the focus time adds up.
- Keeps all-time stats, with weekly, monthly and all-time leaderboards.
- Lets you create a team, and invite others with a link that adds them to it. An invite-only team shows its link to the leader and moderators alone.
- Plays lo-fi and nature sounds that adjust when a break starts.
- Sends a notification when a session ends while the tab is in the background.
- Shows your live Discord activity on your profile.
- Comes in a light and a dark theme.

![The weekly leaderboard, with demo data](docs/leaderboard.webp)

## Run it

```bash
git clone https://github.com/TuranGe/velocity.git
cd velocity
npm install
cp backend/.env.example backend/.env
npm run dev
```

The frontend opens at `http://localhost:5173`, the API at `http://localhost:3717`. The data goes into `backend/velocity.db`.

To put it online, follow [`DEPLOY.md`](DEPLOY.md).

| Command | What it does |
|---|---|
| `npm run dev` | Starts backend and frontend, both reloading on changes |
| `npm run dev:bot` | Starts the Discord presence bot (run `npm run install:all` first) |
| `npm run start` | Runs the API and a preview of the built frontend |
| `npm run build` | Builds the frontend |
| `npm test` | Runs the API tests |
| `npm run db:seed` | Adds demo people and teams to the local database |
| `npm run db:import` | Copies an old `velocity.db.json` into the database |

## How it is built

| Layer | Technology |
|---|---|
| Frontend | [SvelteKit](https://svelte.dev), animated with [GSAP](https://gsap.com) |
| Backend | [Node.js](https://nodejs.org) and [Express](https://expressjs.com) |
| Database | [SQLite](https://www.sqlite.org): a local file in development, [Turso](https://turso.tech) online |
| Hosting | [Vercel](https://vercel.com), static pages plus one function for the API |
| Sign-in | JSON Web Tokens, and Discord OAuth2 if you want it |

```
velocity/
├── vercel.json               ← Build, routing and headers on Vercel
├── api/index.js              ← Hands every /api request to the Express app
│
├── backend/                  ← Node.js + Express REST API
│   ├── app.js                ← The Express app
│   ├── server.js             ← Local entry point (port 3717)
│   ├── config.js             ← Reads and checks the environment variables
│   ├── db.js, migrations.js  ← Database access and tables
│   ├── routes/               ← Route handlers (auth, sessions, tasks, teams, …)
│   ├── scripts/              ← Migrate, seed, import
│   └── tests/                ← API tests (node:test)
│
├── frontend/                 ← SvelteKit app, built to static files
│   └── src/
│       ├── lib/
│       │   ├── components/   ← UI components (Timer, TaskPanel, Navbar, …)
│       │   ├── stores/       ← Svelte stores: timer, tasks, api, theme, audio
│       │   └── utils/        ← Helpers: GSAP, notifications, audio engine, stats
│       └── routes/           ← Pages: home, /stats, /leaderboard, /teams, /profile
│
└── discord-bot/              ← Optional presence bot, runs on its own
```

## Settings

Everything is set in `backend/.env`. [`backend/.env.example`](backend/.env.example) lists every value. Only `JWT_SECRET` is required, and Discord sign-in and the presence bot switch themselves off when they aren't set up. The frontend needs no settings.

See [`OAUTH_SETUP.md`](./OAUTH_SETUP.md) for a full Discord OAuth walkthrough.

## API

All endpoints are prefixed with `/api`.

### Auth

```
POST   /api/auth/register                 Create an account (returns tokens)
POST   /api/auth/login                    Sign in
POST   /api/auth/refresh                  Trade a refresh token for new tokens
GET    /api/auth/me                       The signed-in user
PATCH  /api/auth/me                       Update name, bio, photo or password
POST   /api/auth/discord/start            Begin signing in with Discord
POST   /api/auth/discord/link/start       Begin connecting Discord to the signed-in account
POST   /api/auth/discord/complete         Finish either one
```

### Users

```
GET    /api/users/:username/profile       Public profile
GET    /api/users/:id/avatar              Uploaded photo
```

### Sessions

```
POST   /api/sessions                      Record a completed session
GET    /api/sessions/me                   Your stats, recent sessions and streak
GET    /api/sessions/last-week            Last calendar week
```

### Tasks

```
GET    /api/tasks                         Your tasks
GET    /api/tasks/team/:teamId            Tasks of a team you are in
POST   /api/tasks                         Create a task
PATCH  /api/tasks/:id                     Update a task (done, text, spent)
DELETE /api/tasks/:id                     Delete a task
```

### Leaderboard

```
GET    /api/leaderboard                   Rankings (?period=week|month|alltime, search, limit, offset)
```

### Teams

```
GET    /api/teams                         List teams (?category, limit, offset)
GET    /api/teams/:id                     One team with its members
PATCH  /api/teams/:id                     Switch invite_only on or off (leader)
POST   /api/teams                         Create a team (returns invite code)
POST   /api/teams/invite-only             Create an invite-only team
POST   /api/teams/join                    Join a team with an invite code
DELETE /api/teams/:id/leave               Leave a team
POST   /api/teams/:id/transfer            Hand over leadership
PATCH  /api/teams/:id/members/:userId/role  Change a role
DELETE /api/teams/:id/members/:userId     Remove a member
DELETE /api/teams/:id                     Delete a team
```

### Discord

```
GET    /api/discord/presence/:discordId   Live presence of someone who connected Discord
```

## License

[MIT](LICENSE)

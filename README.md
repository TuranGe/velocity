# velocity

A minimal, distraction-free focus timer built for developers and students. The time you put in counts towards your tasks, your stats and, if you want company, your team.

[How it works](https://turange.vercel.app/projects/velocity) · [Report a bug](https://github.com/TuranGe/velocity/issues)

![The focus timer during a session](docs/timer.webp)

## What it does

- Runs Pomodoro sessions with short and long breaks.
- Links tasks to sessions. They complete themselves as the focus time adds up.
- Keeps all-time stats, with weekly, monthly and all-time leaderboards.
- Lets you create a team, or join one with an invite code.
- Plays lo-fi and nature sounds that adjust when a break starts.
- Sends a notification when a session ends while the tab is in the background.
- Shows your live Discord activity on your profile.
- Speaks English and Turkish, in a light and a dark theme.

![The weekly leaderboard, with demo data](docs/leaderboard.webp)

## Run it

```bash
git clone https://github.com/TuranGe/velocity.git
cd velocity
npm run install:all
npm run dev
```

The frontend opens at `http://localhost:5173`, the API at `http://localhost:3717`.

| Command | What it does |
|---|---|
| `npm run dev` | Starts backend and frontend, both reloading on changes |
| `npm run start` | Runs both the way they go into production |
| `npm run build` | Builds the frontend |
| `npm run install:all` | Installs everything for root, backend and frontend |

## How it is built

| Layer | Technology |
|---|---|
| Frontend | [SvelteKit](https://svelte.dev), animated with [GSAP](https://gsap.com) |
| Backend | [Node.js](https://nodejs.org) and [Express](https://expressjs.com) |
| Database | [SQLite](https://www.sqlite.org) in memory through [sql.js](https://sql.js.org), with a snapshot on disk after every write |
| Sign-in | JSON Web Tokens, and Discord OAuth2 if you want it |

```
velocity/
├── package.json              ← Root config — runs both services with concurrently
│
├── backend/                  ← Node.js + Express REST API
│   ├── server.js             ← Entry point (port 3717)
│   ├── db.js                 ← SQLite database layer (via sql.js, runs in-memory)
│   ├── middleware.js          ← Auth middleware (JWT)
│   ├── routes/               ← Route handlers (auth, sessions, tasks, teams, etc.)
│   └── velocity.db.json      ← Persisted database snapshot (auto-saved on write)
│
└── frontend/                 ← SvelteKit app
    └── src/
        ├── lib/
        │   ├── components/   ← UI components (Timer, TaskPanel, Navbar, …)
        │   ├── stores/       ← Svelte stores: timer, tasks, i18n, api, theme, audio
        │   └── utils/        ← Helpers: GSAP, notifications, audio engine, stats
        └── routes/           ← Pages: home, /stats, /leaderboard, /teams, /profile
```

## Settings

Create a `.env` file in `backend/` and `frontend/` for optional integrations.

**backend/.env**
```env
JWT_SECRET=your_secret_here
DISCORD_BOT_TOKEN=your_bot_token       # Optional — enables Discord presence
```

**frontend/.env**
```env
VITE_DISCORD_CLIENT_ID=your_client_id  # Optional — enables Discord OAuth login
VITE_DISCORD_REDIRECT=http://localhost:5173/auth/discord
VITE_API_URL=http://localhost:3717
```

See [`OAUTH_SETUP.md`](./OAUTH_SETUP.md) for a full Discord OAuth walkthrough.

## API

All endpoints are prefixed with `/api`.

### Auth

```
POST   /api/auth                    Register or log in (returns JWT)
```

### Sessions

```
POST   /api/sessions                Record a completed focus session
GET    /api/sessions/user/:id       Get stats + recent sessions for a user
```

### Tasks

```
GET    /api/tasks/:userId           List all tasks for a user
POST   /api/tasks                   Create a new task
PATCH  /api/tasks/:id               Update a task (done, text, pomodoros, …)
DELETE /api/tasks/:id               Delete a task
```

### Leaderboard

```
GET    /api/leaderboard             Global rankings (supports ?period=week|month|alltime)
```

### Teams

```
GET    /api/teams                   List all teams (supports ?search, ?category)
POST   /api/teams                   Create a team (returns invite code)
POST   /api/teams/join              Join a team with an invite code
DELETE /api/teams/:id/leave         Leave a team
```

### Discord

```
GET    /api/discord/presence/:id    Fetch live Discord presence for a user
```

## License

[MIT](LICENSE)

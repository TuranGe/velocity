# Velocity Timer — Backend API

Node.js and Express. Run it from the repository root with `npm run dev`. The [main README](../README.md) lists the settings, commands and endpoints, and [DEPLOY.md](../DEPLOY.md) covers Vercel.

- `app.js` builds the app without side effects. `server.js` runs it locally, `../api/index.js` on Vercel.
- `db.js` offers `query`, `run` and `batch`. A batch is one transaction. Checks that guard a limit or a role belong inside its SQL, so that parallel requests can't slip past them.
- New tables and columns go into `migrations.js` as a new entry. Locally they apply on start, online during the production build.
- `npm test` uses a throwaway database and never contacts Discord.

// Applied in order, each one exactly once. Never edit a released entry, add a new one.
export const migrations = [
  {
    id: 1,
    name: 'initial schema',
    statements: [
      `CREATE TABLE users (
        id            TEXT PRIMARY KEY,
        username      TEXT UNIQUE NOT NULL,
        email         TEXT UNIQUE,
        password      TEXT,
        profile_image TEXT,
        provider      TEXT NOT NULL DEFAULT 'local',
        discord_id    TEXT,
        bio           TEXT DEFAULT '',
        created_at    INTEGER DEFAULT (strftime('%s','now'))
      )`,
      // Identities confirmed with the provider itself. Only these can sign in.
      `CREATE TABLE oauth_accounts (
        provider         TEXT NOT NULL,
        provider_user_id TEXT NOT NULL,
        user_id          TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        created_at       INTEGER DEFAULT (strftime('%s','now')),
        PRIMARY KEY (provider, provider_user_id),
        UNIQUE (user_id, provider)
      )`,
      `CREATE TABLE oauth_states (
        state_hash   TEXT PRIMARY KEY,
        browser_hash TEXT NOT NULL,
        purpose      TEXT NOT NULL,
        user_id      TEXT REFERENCES users(id) ON DELETE CASCADE,
        expires_at   INTEGER NOT NULL
      )`,
      // Kept apart from users so that lists never carry image data.
      `CREATE TABLE user_avatars (
        user_id    TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
        mime       TEXT NOT NULL,
        data       BLOB NOT NULL
      )`,
      `CREATE TABLE sessions (
        id           TEXT PRIMARY KEY,
        user_id      TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        mode         TEXT NOT NULL DEFAULT 'focus',
        duration     INTEGER NOT NULL DEFAULT 1500,
        completed_at INTEGER DEFAULT (strftime('%s','now'))
      )`,
      `CREATE TABLE teams (
        id          TEXT PRIMARY KEY,
        name        TEXT UNIQUE NOT NULL,
        color       TEXT DEFAULT '#f97316',
        category    TEXT DEFAULT 'general',
        invite_code TEXT UNIQUE NOT NULL,
        created_by  TEXT NOT NULL REFERENCES users(id),
        created_at  INTEGER DEFAULT (strftime('%s','now'))
      )`,
      `CREATE TABLE team_members (
        team_id   TEXT NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
        user_id   TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        role      TEXT NOT NULL DEFAULT 'member',
        joined_at INTEGER DEFAULT (strftime('%s','now')),
        PRIMARY KEY (team_id, user_id)
      )`,
      `CREATE TABLE tasks (
        id         TEXT PRIMARY KEY,
        user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        team_id    TEXT REFERENCES teams(id) ON DELETE CASCADE,
        text       TEXT NOT NULL,
        type       TEXT NOT NULL DEFAULT 'personal',
        done       INTEGER DEFAULT 0,
        pomodoros  INTEGER DEFAULT 1,
        spent      INTEGER DEFAULT 0,
        created_at INTEGER DEFAULT (strftime('%s','now')),
        done_at    INTEGER
      )`,
      `CREATE TABLE rate_limits (
        key      TEXT PRIMARY KEY,
        hits     INTEGER NOT NULL,
        reset_at INTEGER NOT NULL
      )`,
      `CREATE INDEX idx_sessions_user_time    ON sessions(user_id, completed_at)`,
      `CREATE INDEX idx_sessions_completed_at ON sessions(completed_at)`,
      `CREATE INDEX idx_tasks_user_id         ON tasks(user_id)`,
      `CREATE INDEX idx_tasks_team_id         ON tasks(team_id)`,
      `CREATE INDEX idx_team_members_user_id  ON team_members(user_id)`,
      `CREATE INDEX idx_users_discord_id      ON users(discord_id)`,
      `CREATE UNIQUE INDEX idx_one_leader_per_team ON team_members(team_id) WHERE role = 'leader'`,
    ],
  },
  {
    id: 2,
    name: 'invite-only teams',
    statements: [
      // A team with a row here is invite-only. Its code is kept out of the teams table,
      // because older deployments share this database and show everything in there.
      `CREATE TABLE private_codes (
        team_id TEXT PRIMARY KEY REFERENCES teams(id) ON DELETE CASCADE,
        code    TEXT UNIQUE NOT NULL
      )`,
    ],
  },
];

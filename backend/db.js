import { config } from './config.js';
import { migrations } from './migrations.js';

const { url, authToken, remote } = config.database;

// The web client speaks HTTP only, so serverless functions don't need the
// native SQLite binding. Local development uses a plain SQLite file.
const { createClient } = remote
  ? await import('@libsql/client/web')
  : await import('@libsql/client');

export const client = createClient({ url, authToken });

const toRows = ({ columns, rows }) =>
  rows.map((row) => Object.fromEntries(columns.map((c, i) => [c, row[i]])));

export async function query(sql, args = []) {
  return toRows(await client.execute({ sql, args }));
}

/** Runs one write and returns the number of affected rows. */
export async function run(sql, args = []) {
  return (await client.execute({ sql, args })).rowsAffected;
}

/**
 * Runs [sql, args] pairs in one atomic transaction: all of them apply or none do.
 * Limits and roles are checked inside the SQL, so parallel requests can't race them.
 */
export async function batch(statements) {
  const results = await client.batch(statements.map(([sql, args = []]) => ({ sql, args })), 'write');
  return results.map((r) => r.rowsAffected);
}

export function isConstraintError(error, detail = '') {
  const text = `${error?.code ?? ''} ${error?.message ?? ''}`;
  return /SQLITE_CONSTRAINT|constraint failed/i.test(text) && text.includes(detail);
}

/** Applies every migration that this database hasn't seen yet. */
export async function migrate() {
  await run('CREATE TABLE IF NOT EXISTS schema_migrations (id INTEGER PRIMARY KEY, name TEXT NOT NULL, applied_at INTEGER NOT NULL)');
  const appliedIds = async () => new Set((await query('SELECT id FROM schema_migrations')).map((r) => r.id));
  const applied = await appliedIds();
  const pending = migrations.filter((m) => !applied.has(m.id));
  for (const { id, name, statements } of pending) {
    try {
      await batch([
        ...statements.map((sql) => [sql]),
        ['INSERT INTO schema_migrations (id, name, applied_at) VALUES (?,?,?)', [id, name, Math.floor(Date.now() / 1000)]],
      ]);
    } catch (e) {
      // Another build may have applied the same step a moment earlier.
      if (!(await appliedIds()).has(id)) throw e;
    }
  }
  return pending.map((m) => m.name);
}

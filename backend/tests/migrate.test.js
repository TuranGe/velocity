import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { createClient } from '@libsql/client';

const dir = mkdtempSync(join(tmpdir(), 'velocity-test-'));
process.env.TURSO_DATABASE_URL = `file:${join(dir, 'test.db').replace(/\\/g, '/')}`;
process.env.JWT_SECRET = 'only-for-tests-0123456789-abcdefghij';
const { client, migrate, query } = await import('../db.js');
const { migrations } = await import('../migrations.js');

after(() => {
  client.close();
  try { rmSync(dir, { recursive: true, force: true }); } catch { /* Windows may still hold the file */ }
});

test('builds that set up the same database at once all succeed', async () => {
  await Promise.all([migrate(), migrate(), migrate()]);
  assert.equal((await query('SELECT * FROM schema_migrations')).length, migrations.length);
});

test('teams from before invite-only existed stay open and keep their code', async () => {
  const old = mkdtempSync(join(tmpdir(), 'velocity-test-'));
  const db = createClient({ url: `file:${join(old, 'old.db').replace(/\\/g, '/')}` });
  await db.batch([
    ...migrations[0].statements,
    "INSERT INTO users (id, username) VALUES ('u','u')",
    "INSERT INTO teams (id, name, invite_code, created_by) VALUES ('t','Old','OLDCODE','u')",
    ...migrations[1].statements,
    // What the version before still does while the new one is being built.
    "INSERT INTO teams (id, name, invite_code, created_by) VALUES ('t2','Old 2','OLDCODE2','u')",
  ], 'write');
  const { rows } = await db.execute('SELECT invite_code FROM teams ORDER BY id');
  const { rows: closed } = await db.execute('SELECT * FROM private_codes');
  db.close();
  assert.deepEqual(rows.map((r) => r.invite_code), ['OLDCODE', 'OLDCODE2']);
  assert.equal(closed.length, 0);
  try { rmSync(old, { recursive: true, force: true }); } catch { /* Windows may still hold the file */ }
});

test('a broken migration stops and leaves no trace', async () => {
  migrations.push({ id: 999, name: 'broken', statements: ['CREATE TABLE half_done (id TEXT)', 'THIS IS NOT SQL'] });
  await assert.rejects(migrate());
  migrations.pop();
  assert.equal((await query("SELECT 1 FROM sqlite_master WHERE name='half_done'")).length, 0);
  assert.equal((await query('SELECT 1 FROM schema_migrations WHERE id=999')).length, 0);
});

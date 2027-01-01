import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';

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

test('a broken migration stops and leaves no trace', async () => {
  migrations.push({ id: 999, name: 'broken', statements: ['CREATE TABLE half_done (id TEXT)', 'THIS IS NOT SQL'] });
  await assert.rejects(migrate());
  migrations.pop();
  assert.equal((await query("SELECT 1 FROM sqlite_master WHERE name='half_done'")).length, 0);
  assert.equal((await query('SELECT 1 FROM schema_migrations WHERE id=999')).length, 0);
});

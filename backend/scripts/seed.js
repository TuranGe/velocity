// Fills a local database with demo people, sessions and teams: npm run db:seed
import 'dotenv/config';
const { config } = await import('../config.js');
const { batch, migrate } = await import('../db.js');

if (config.database.remote) {
  console.error('Demo data is for local databases only. TURSO_DATABASE_URL points to a remote one.');
  process.exit(1);
}
await migrate();

const people = [
  ['demo-1', 'nova_dev', 142], ['demo-2', 'px_coder', 118], ['demo-3', 'zoe.makes', 97],
  ['demo-4', 'rustacean', 84], ['demo-5', 'byte_witch', 71], ['demo-6', 'alex_w', 56],
  ['demo-7', 'kaito.dev', 49], ['demo-8', 'noctua', 78], ['demo-9', 'v3ctr', 65],
];
const teams = [
  ['team-1', 'Morning Grind', '#f97316', 'productivity', 'MGRIND', 'demo-1'],
  ['team-2', 'Night Owls', '#8b5cf6', 'study', 'NOWLS', 'demo-8'],
  ['team-3', 'Code & Coffee', '#06b6d4', 'work', 'CNCOFF', 'demo-2'],
  ['team-4', 'Deep Learners', '#10b981', 'study', 'DPLEARN', 'demo-3'],
  ['team-5', 'Game Builders', '#ef4444', 'gaming', 'GAMEBLD', 'demo-4'],
  ['team-6', 'Focus Gang', '#eab308', 'general', 'FOCGANG', 'demo-5'],
];
const members = [
  ['team-1', 'demo-1', 'leader'], ['team-1', 'demo-6', 'member'], ['team-1', 'demo-7', 'member'], ['team-1', 'demo-2', 'member'], ['team-1', 'demo-3', 'moderator'],
  ['team-2', 'demo-8', 'leader'], ['team-2', 'demo-9', 'member'], ['team-2', 'demo-5', 'member'],
  ['team-3', 'demo-2', 'leader'], ['team-3', 'demo-4', 'member'], ['team-3', 'demo-6', 'member'], ['team-3', 'demo-1', 'member'],
  ['team-4', 'demo-3', 'leader'], ['team-4', 'demo-7', 'member'], ['team-4', 'demo-9', 'member'],
  ['team-5', 'demo-4', 'leader'], ['team-5', 'demo-5', 'member'],
  ['team-6', 'demo-5', 'leader'], ['team-6', 'demo-8', 'member'], ['team-6', 'demo-1', 'member'],
];
const now = Math.floor(Date.now() / 1000);

await batch([
  ...people.map(([id, name]) => ["INSERT OR IGNORE INTO users (id, username, profile_image, provider) VALUES (?,?,?,'demo')",
    [id, name, `https://api.dicebear.com/7.x/identicon/png?seed=${encodeURIComponent(name)}`]]),
  ...people.flatMap(([id, , count]) => Array.from({ length: count }, (_, i) =>
    ["INSERT OR IGNORE INTO sessions (id, user_id, mode, duration, completed_at) VALUES (?,?,'focus',1500,?)",
      [`seed-${id}-${i}`, id, now - Math.floor(Math.random() * 30 * 86400)]])),
  ...teams.map((t) => ['INSERT OR IGNORE INTO teams (id, name, color, category, invite_code, created_by) VALUES (?,?,?,?,?,?)', t]),
  ...members.map((m) => ['INSERT OR IGNORE INTO team_members (team_id, user_id, role) VALUES (?,?,?)', m]),
]);
console.log(`[DB] Demo data is in place: ${people.length} people, ${teams.length} teams`);

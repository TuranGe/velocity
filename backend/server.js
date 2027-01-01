// Local entry point. On Vercel the app is served by api/index.js instead.
import 'dotenv/config';
import { existsSync } from 'fs';

const { config } = await import('./config.js');
const { migrate } = await import('./db.js');
const { default: app } = await import('./app.js');

if (!config.database.remote) {
  const legacy = new URL('./velocity.db.json', import.meta.url);
  const firstRun = (await migrate()).length > 0;
  if (firstRun && existsSync(legacy))
    console.log('[DB] Found an older velocity.db.json. To bring its data over: npm run db:import');
}

app.listen(config.port, () => console.log(`\n🚀 Velocity API v2.0 → http://localhost:${config.port}\n`));

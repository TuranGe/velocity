// Creates or updates the tables of the configured database: npm run db:migrate
import 'dotenv/config';
const { migrate } = await import('../db.js');
const applied = await migrate();
console.log(applied.length ? `[DB] Applied: ${applied.join(', ')}` : '[DB] Already up to date');

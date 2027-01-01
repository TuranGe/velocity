// Runs at the start of a Vercel build. A missing setting stops the build here with a
// readable message, instead of turning into errors on the live site.
const production = process.env.VERCEL_ENV === 'production';
try {
  const { migrate } = await import('../db.js');
  // Previews may share the live database, so only a production build changes its tables.
  if (production) console.log('[DB] Applied:', (await migrate()).join(', ') || 'nothing, already up to date');
  process.exit(0);
} catch (e) {
  console.error(`\n${e.message}\n\nAdd the values under Project Settings → Environment Variables. See DEPLOY.md.\n`);
  if (production) process.exit(1);
  console.warn('This is a preview, so the build goes on, but the API will not work in it.\n');
  process.exit(0);
}

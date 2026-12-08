// Applies the SQL migrations in backend/drizzle with the runtime drizzle-orm migrator,
// so production images (which have no drizzle-kit) can migrate: `node dist/db/migrate.js`.
// Uses the same journal table as `drizzle-kit migrate`, so the two can be mixed.
import { resolve } from 'node:path';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { Pool } from 'pg';

try {
  process.loadEnvFile('.env');
} catch {
  /* env comes from the host */
}

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL is not set');
  // dist/db/migrate.js → ../../drizzle (backend/drizzle locally, /app/drizzle in the image)
  const migrationsFolder = resolve(__dirname, '../../drizzle');
  const pool = new Pool({ connectionString: url, max: 1 });
  try {
    await migrate(drizzle(pool), { migrationsFolder });
    console.log(`migrations applied from ${migrationsFolder}`);
  } finally {
    await pool.end();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});

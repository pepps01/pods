// Seeds reference data. Safe to run repeatedly: `pnpm db:seed`.
import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import { categories } from './schema';

const CATEGORIES = [
  'Fiction',
  'Romance',
  'Thriller',
  'Essay',
  'Poetry',
  'Comedy',
  'Fantasy',
  'Horror',
  'Faith',
  'Campus',
];

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL is not set');
  const pool = new Pool({ connectionString: url });
  const db = drizzle(pool);
  await db
    .insert(categories)
    .values(CATEGORIES.map((name, i) => ({ name, slug: name.toLowerCase(), sortOrder: i })))
    .onConflictDoNothing({ target: categories.slug });
  console.log(`seeded ${CATEGORIES.length} categories`);
  await pool.end();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});

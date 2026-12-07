// Creates the first admin, or promotes an existing account to admin.
//
//   pnpm --filter @pods/api admin:create --email you@example.com --username you --name "Your Name"
//
// The password is read from the ADMIN_PASSWORD env var (so it never lands in shell
// history) or prompted for interactively.
import { createInterface } from 'node:readline/promises';
import { parseArgs } from 'node:util';
import { hash } from '@node-rs/argon2';
import { and, eq, isNull } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import { uuidv7 } from 'uuidv7';
import { adminAuditLog, userProfiles, users } from './schema';

async function main() {
  const { values } = parseArgs({
    // pnpm forwards a literal "--" separator; drop it.
    args: process.argv.slice(2).filter((x) => x !== '--'),
    options: { email: { type: 'string' }, username: { type: 'string' }, name: { type: 'string' } },
  });
  const email = values.email?.trim().toLowerCase();
  if (!email) throw new Error('--email is required');

  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  const db = drizzle(pool);
  const [existing] = await db
    .select()
    .from(users)
    .where(and(eq(users.email, email), isNull(users.deletedAt)))
    .limit(1);

  if (existing) {
    await db.transaction(async (tx) => {
      await tx.update(users).set({ role: 'admin', status: 'active' }).where(eq(users.id, existing.id));
      await tx.insert(adminAuditLog).values({
        adminId: existing.id,
        action: 'user.role_change',
        entity: 'user',
        entityId: existing.id,
        reason: 'Promoted to admin from the command line',
        before: { role: existing.role, status: existing.status },
        after: { role: 'admin', status: 'active' },
      });
    });
    console.log(`${email} is now an admin.`);
  } else {
    const username = values.username?.trim().toLowerCase();
    if (!username || !/^[a-z0-9_]{3,30}$/.test(username)) {
      throw new Error('--username is required for a new account (3–30 letters, numbers or _)');
    }
    let password = process.env.ADMIN_PASSWORD;
    if (!password) {
      const rl = createInterface({ input: process.stdin, output: process.stdout });
      password = await rl.question('Password (10+ characters): ');
      rl.close();
    }
    if (password.length < 10) throw new Error('Password must be at least 10 characters');

    const id = uuidv7();
    const passwordHash = await hash(password, { memoryCost: 19_456, timeCost: 2, parallelism: 1 });
    await db.transaction(async (tx) => {
      await tx.insert(users).values({ id, email, passwordHash, role: 'admin', emailVerifiedAt: new Date() });
      await tx.insert(userProfiles).values({ userId: id, username, displayName: values.name ?? username });
      await tx.insert(adminAuditLog).values({
        adminId: id,
        action: 'user.create_admin',
        entity: 'user',
        entityId: id,
        reason: 'First admin created from the command line',
        after: { role: 'admin' },
      });
    });
    console.log(`Admin ${email} (@${username}) created.`);
  }
  await pool.end();
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});

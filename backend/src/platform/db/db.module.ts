import { Global, Inject, Injectable, Module, type OnApplicationShutdown } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from '../../db/schema';
import { ENV, type Env } from '../config/config.module';
import { UNIT_OF_WORK, type Tx, type UnitOfWork } from './tx';

export type Db = NodePgDatabase<typeof schema>;
export const DB = Symbol('Db');
const PG_POOL = Symbol('PgPool');

/** Repositories call this to run on the caller's transaction, or on the pool when there is none. */
export const executor = (db: Db, tx?: Tx): Db => (tx as unknown as Db | undefined) ?? db;

@Injectable()
export class DrizzleUnitOfWork implements UnitOfWork {
  constructor(@Inject(DB) private readonly db: Db) {}
  run<T>(work: (tx: Tx) => Promise<T>): Promise<T> {
    return this.db.transaction((tx) => work(tx as unknown as Tx));
  }
}

@Injectable()
export class DatabaseHealth {
  constructor(@Inject(DB) private readonly db: Db) {}
  async ping(): Promise<boolean> {
    try {
      await this.db.execute(sql`select 1`);
      return true;
    } catch {
      return false;
    }
  }
}

@Injectable()
class PoolCloser implements OnApplicationShutdown {
  constructor(@Inject(PG_POOL) private readonly pool: Pool) {}
  async onApplicationShutdown() {
    await this.pool.end();
  }
}

@Global()
@Module({
  providers: [
    {
      provide: PG_POOL,
      inject: [ENV],
      useFactory: (env: Env) => new Pool({ connectionString: env.DATABASE_URL, max: env.PG_POOL_MAX }),
    },
    { provide: DB, inject: [PG_POOL], useFactory: (pool: Pool): Db => drizzle(pool, { schema }) },
    { provide: UNIT_OF_WORK, useClass: DrizzleUnitOfWork },
    DatabaseHealth,
    PoolCloser,
  ],
  exports: [DB, UNIT_OF_WORK, DatabaseHealth],
})
export class DbModule {}

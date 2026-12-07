import { Inject, Injectable } from '@nestjs/common';
import { ENV, type Env } from '../../../platform/config/config.module';
import { DatabaseHealth } from '../../../platform/db/db.module';
import { MqService } from '../../../platform/mq/mq.service';
import { RedisHealth } from '../../../platform/redis/redis.module';

export interface HealthReport {
  version: string;
  database: boolean;
  redis: boolean;
  queue: boolean;
}

@Injectable()
export class HealthService {
  constructor(
    @Inject(ENV) private readonly env: Env,
    private readonly db: DatabaseHealth,
    private readonly redis: RedisHealth,
    private readonly mq: MqService,
  ) {}

  async check(): Promise<HealthReport> {
    const [database, redis] = await Promise.all([this.db.ping(), this.redis.ping()]);
    return { version: this.env.APP_VERSION, database, redis, queue: this.mq.isConnected() };
  }
}

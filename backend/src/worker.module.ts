import {
  Injectable,
  Logger,
  Module,
  type OnApplicationBootstrap,
  type OnApplicationShutdown,
} from '@nestjs/common';
import { DiscoveryModule } from './modules/discovery/discovery.module';
import { PaymentsModule } from './modules/payments/payments.module';
import { ClearingService } from './modules/payments/services/clearing.service';
import { ReconciliationService } from './modules/payments/services/reconciliation.service';
import { WithdrawalsService } from './modules/payments/services/withdrawals.service';
import { NOTIFICATION_EVENTS, NotificationsService } from './modules/social/services/notifications.service';
import { SocialModule } from './modules/social/social.module';
import { TrendingService } from './modules/discovery/services/trending.service';
import { StoriesModule } from './modules/stories/stories.module';
import { StoriesService } from './modules/stories/services/stories.service';
import { MqService } from './platform/mq/mq.service';
import { PlatformModule } from './platform/platform.module';

/**
 * Consumers are thin "controllers" for messages: they parse the payload and call
 * the same services the HTTP controllers use.
 */
@Injectable()
class SystemConsumer implements OnApplicationBootstrap {
  private readonly log = new Logger('SystemConsumer');
  constructor(private readonly mq: MqService) {}

  async onApplicationBootstrap() {
    await this.mq.consume({ queue: 'worker.system', routingKeys: ['system.#'] }, async (payload) => {
      this.log.log({ payload }, 'system event received');
    });
  }
}

/**
 * Turns domain events into in-app notifications. A handler error dead-letters the
 * message (worker.notifications.dlq) instead of retrying forever.
 */
@Injectable()
class NotificationsConsumer implements OnApplicationBootstrap {
  constructor(
    private readonly mq: MqService,
    private readonly notifications: NotificationsService,
  ) {}

  async onApplicationBootstrap() {
    await this.mq.consume({ queue: 'worker.notifications', routingKeys: NOTIFICATION_EVENTS }, (payload, msg) =>
      this.notifications.handle(msg.fields.routingKey, payload),
    );
  }
}

/**
 * Publishes scheduled stories. A database poll (every 30 s, on the partial index of
 * scheduled stories) instead of delayed messages: it survives restarts, needs no broker
 * plugin, and a story can be rescheduled or unpublished without cancelling a message.
 * Publishing at most ~30 s late is fine for this feature.
 */
@Injectable()
class ScheduledPublisher implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly log = new Logger('ScheduledPublisher');
  private timer?: NodeJS.Timeout;
  private running = false;

  constructor(private readonly stories: StoriesService) {}

  onApplicationBootstrap() {
    void this.tick();
    this.timer = setInterval(() => void this.tick(), 30_000);
  }

  private async tick() {
    if (this.running) return;
    this.running = true;
    try {
      const { published, reverted } = await this.stories.publishDue();
      if (published || reverted) this.log.log({ published, reverted }, 'scheduled stories processed');
    } catch (e) {
      this.log.error(`scheduled publish failed: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      this.running = false;
    }
  }

  onApplicationShutdown() {
    clearInterval(this.timer);
  }
}

/** Rebuilds trending scores every 10 minutes (and once at start). Cheap: one grouped query. */
@Injectable()
class TrendingJob implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly log = new Logger('TrendingJob');
  private timer?: NodeJS.Timeout;
  private running = false;

  constructor(private readonly trending: TrendingService) {}

  onApplicationBootstrap() {
    void this.tick();
    this.timer = setInterval(() => void this.tick(), 10 * 60_000);
  }

  private async tick() {
    if (this.running) return;
    this.running = true;
    try {
      const scored = await this.trending.recompute();
      this.log.log({ scored }, 'trending recomputed');
    } catch (e) {
      this.log.error(`trending failed: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      this.running = false;
    }
  }

  onApplicationShutdown() {
    clearInterval(this.timer);
  }
}

/** Runs `work` every `everyMs` (and once at start), never overlapping itself. */
abstract class IntervalJob implements OnApplicationBootstrap, OnApplicationShutdown {
  protected abstract readonly everyMs: number;
  protected abstract readonly log: Logger;
  protected abstract work(): Promise<void>;
  private timer?: NodeJS.Timeout;
  private running = false;

  onApplicationBootstrap() {
    void this.tick();
    this.timer = setInterval(() => void this.tick(), this.everyMs);
  }

  private async tick() {
    if (this.running) return;
    this.running = true;
    try {
      await this.work();
    } catch (e) {
      this.log.error(`failed: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      this.running = false;
    }
  }

  onApplicationShutdown() {
    clearInterval(this.timer);
  }
}

/** Sends requested withdrawals to the provider and checks on ones stuck in `processing`. */
@Injectable()
class PayoutJob extends IntervalJob {
  protected readonly everyMs = 30_000;
  protected readonly log = new Logger('PayoutJob');
  constructor(private readonly withdrawals: WithdrawalsService) {
    super();
  }
  protected async work() {
    const sent = await this.withdrawals.processDue();
    const checked = await this.withdrawals.verifyStale();
    if (sent || checked) this.log.log({ sent, checked }, 'payouts processed');
  }
}

/** Moves creator earnings from pending to available once the pending period ends. */
@Injectable()
class ClearingJob extends IntervalJob {
  // Every minute: one indexed query, and earnings become available close to their date.
  protected readonly everyMs = 60_000;
  protected readonly log = new Logger('ClearingJob');
  constructor(private readonly clearing: ClearingService) {
    super();
  }
  protected async work() {
    const { cleared, amountMinor } = await this.clearing.clearDue();
    if (cleared) this.log.log({ cleared, amountMinor: amountMinor.toString() }, 'earnings cleared');
  }
}

/** Checks cached wallet balances against the ledger once a day (and at start). */
@Injectable()
class ReconciliationJob extends IntervalJob {
  protected readonly everyMs = 24 * 60 * 60_000;
  protected readonly log = new Logger('ReconciliationJob');
  constructor(private readonly reconciliation: ReconciliationService) {
    super();
  }
  protected async work() {
    await this.reconciliation.run();
  }
}

@Module({
  imports: [PlatformModule, StoriesModule, DiscoveryModule, SocialModule, PaymentsModule],
  providers: [SystemConsumer, NotificationsConsumer, ScheduledPublisher, TrendingJob, PayoutJob, ClearingJob, ReconciliationJob],
})
export class WorkerModule {}

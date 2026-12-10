import {
  Inject,
  Injectable,
  Logger,
  type OnApplicationShutdown,
  type OnModuleInit,
} from '@nestjs/common';
import {
  connect,
  type Channel,
  type ChannelModel,
  type ConsumeMessage,
  type RecoveringChannelModel,
} from 'amqplib';
import { ENV, type Env } from '../config/config.module';
import { memoryBus } from './memory-bus';

/** Topic exchange for domain events (story.published, payment.succeeded, ...). */
export const EVENTS_EXCHANGE = 'pods.events';
/** Dead-letter exchange: messages whose handler throws land in `<queue>.dlq`. */
export const DLX = 'pods.dlx';

export interface QueueBinding {
  queue: string;
  routingKeys: string[];
  prefetch?: number;
}

export type MessageHandler = (payload: unknown, msg: ConsumeMessage) => Promise<void>;

/**
 * RabbitMQ connection with automatic recovery. Exchanges and consumers are
 * declared in `setup`, so they are re-created after every reconnect.
 */
@Injectable()
export class MqService implements OnModuleInit, OnApplicationShutdown {
  private readonly log = new Logger(MqService.name);
  private model?: RecoveringChannelModel;
  private channel?: Channel;
  private connected = false;
  private readonly consumers: { binding: QueueBinding; handler: MessageHandler }[] = [];

  constructor(@Inject(ENV) private readonly env: Env) {}

  /** No RABBITMQ_URL: events go through the in-process bus (single instance, not durable). */
  private get inMemory() {
    return !this.env.RABBITMQ_URL;
  }

  async onModuleInit() {
    if (this.inMemory) {
      this.connected = true;
      this.log.log('RABBITMQ_URL not set: using the in-process event bus');
      return;
    }
    this.model = await connect(this.env.RABBITMQ_URL!, {
      recovery: {
        waitForConnect: false,
        setup: async (model: ChannelModel) => {
          const ch = await model.createChannel();
          await ch.assertExchange(EVENTS_EXCHANGE, 'topic', { durable: true });
          await ch.assertExchange(DLX, 'topic', { durable: true });
          for (const c of this.consumers) await this.attach(ch, c.binding, c.handler);
          this.channel = ch;
          this.connected = true;
        },
      },
    });
    this.model.on('connect', () => this.log.log('connected to RabbitMQ'));
    this.model.on('disconnect', (err) => {
      this.connected = false;
      this.channel = undefined;
      this.log.warn(`RabbitMQ disconnected: ${err.message}`);
    });
    this.model.on('connect-failed', (err) => this.log.warn(`RabbitMQ connect failed: ${err.message}`));
    this.model.on('error', (err) => this.log.error(err.message));
  }

  isConnected() {
    return this.connected;
  }

  /** Publishes a persistent JSON event. Returns false when the broker is unavailable. */
  publish(routingKey: string, payload: unknown): boolean {
    if (this.inMemory) {
      return memoryBus.publish(routingKey, payload, (queue, err) =>
        this.log.error(`consumer ${queue} failed: ${err instanceof Error ? err.message : String(err)}`),
      );
    }
    if (!this.channel || !this.connected) return false;
    return this.channel.publish(
      EVENTS_EXCHANGE,
      routingKey,
      Buffer.from(JSON.stringify(payload)),
      { persistent: true, contentType: 'application/json' },
    );
  }

  /** Registers a consumer (worker only). A failing message is dead-lettered, never requeued in a loop. */
  async consume(binding: QueueBinding, handler: MessageHandler) {
    if (this.inMemory) {
      memoryBus.subscribe(binding.queue, binding.routingKeys, handler);
      return;
    }
    this.consumers.push({ binding, handler });
    if (this.channel) await this.attach(this.channel, binding, handler);
  }

  private async attach(ch: Channel, b: QueueBinding, handler: MessageHandler) {
    const dlq = `${b.queue}.dlq`;
    await ch.assertQueue(dlq, { durable: true });
    await ch.bindQueue(dlq, DLX, b.queue);
    await ch.assertQueue(b.queue, {
      durable: true,
      deadLetterExchange: DLX,
      deadLetterRoutingKey: b.queue,
    });
    for (const key of b.routingKeys) await ch.bindQueue(b.queue, EVENTS_EXCHANGE, key);
    await ch.prefetch(b.prefetch ?? 10);
    await ch.consume(b.queue, (msg) => {
      if (!msg) return;
      let payload: unknown;
      try {
        payload = JSON.parse(msg.content.toString());
      } catch {
        ch.nack(msg, false, false);
        return;
      }
      handler(payload, msg).then(
        () => ch.ack(msg),
        (err: unknown) => {
          this.log.error(`consumer ${b.queue} failed: ${err instanceof Error ? err.message : String(err)}`);
          ch.nack(msg, false, false);
        },
      );
    });
  }

  async onApplicationShutdown() {
    await this.model?.close().catch(() => undefined);
  }
}

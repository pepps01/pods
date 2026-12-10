import type { ConsumeMessage } from 'amqplib';

/**
 * In-process stand-in for the RabbitMQ topic exchange, used when RABBITMQ_URL is not set
 * (single-instance free hosting, with RUN_WORKER_IN_API=true). Module-level on purpose:
 * the API and the worker are separate Nest contexts in one process and must share it.
 *
 * Not durable: events published while nothing consumes them, or during a restart, are lost.
 * Run RabbitMQ for anything beyond one instance.
 */
export type BusHandler = (payload: unknown, msg: ConsumeMessage) => Promise<void>;

interface Subscription {
  queue: string;
  routingKeys: string[];
  handler: BusHandler;
}

const subscriptions: Subscription[] = [];

/** AMQP topic matching: `*` matches exactly one word, `#` matches zero or more words. */
export function topicMatches(pattern: string, routingKey: string): boolean {
  const p = pattern.split('.');
  const k = routingKey.split('.');
  const match = (i: number, j: number): boolean => {
    if (i === p.length) return j === k.length;
    if (p[i] === '#') return match(i + 1, j) || (j < k.length && match(i, j + 1));
    if (j === k.length) return false;
    return (p[i] === '*' || p[i] === k[j]) && match(i + 1, j + 1);
  };
  return match(0, 0);
}

export const memoryBus = {
  subscribe(queue: string, routingKeys: string[], handler: BusHandler) {
    subscriptions.push({ queue, routingKeys, handler });
  },

  /** Delivers asynchronously, like a broker would, so publishers never wait on consumers. */
  publish(routingKey: string, payload: unknown, onError: (queue: string, err: unknown) => void): boolean {
    // JSON round-trip: consumers get the same shape they would get from RabbitMQ.
    const body = JSON.parse(JSON.stringify(payload)) as unknown;
    for (const s of subscriptions) {
      if (!s.routingKeys.some((key) => topicMatches(key, routingKey))) continue;
      const msg = {
        fields: { routingKey, exchange: 'pods.events' },
        properties: {},
        content: Buffer.alloc(0),
      } as unknown as ConsumeMessage;
      setImmediate(() => {
        s.handler(body, msg).catch((err: unknown) => onError(s.queue, err));
      });
    }
    return true;
  },

  /** For tests. */
  reset() {
    subscriptions.length = 0;
  },
};

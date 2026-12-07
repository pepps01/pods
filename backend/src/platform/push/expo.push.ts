import { Logger } from '@nestjs/common';
import type { PushMessage, PushPort, PushResult } from './push.port';

const ENDPOINT = 'https://exp.host/--/api/v2/push/send';
const BATCH = 100;

interface Ticket {
  status: 'ok' | 'error';
  details?: { error?: string };
}

/** Expo push API. An access token is optional (enhanced security in the Expo dashboard). */
export class ExpoPush implements PushPort {
  private readonly log = new Logger(ExpoPush.name);

  constructor(private readonly accessToken?: string) {}

  async send(messages: PushMessage[]): Promise<PushResult> {
    const invalidTokens: string[] = [];
    for (let i = 0; i < messages.length; i += BATCH) {
      const batch = messages.slice(i, i + BATCH);
      const res = await fetch(ENDPOINT, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          ...(this.accessToken ? { Authorization: `Bearer ${this.accessToken}` } : {}),
        },
        body: JSON.stringify(batch.map((m) => ({ ...m, sound: 'default' }))),
        signal: AbortSignal.timeout(10_000),
      });
      if (!res.ok) {
        this.log.warn(`expo push failed: HTTP ${res.status}`);
        continue;
      }
      const { data } = (await res.json()) as { data?: Ticket[] };
      data?.forEach((t, j) => {
        if (t.status === 'error' && t.details?.error === 'DeviceNotRegistered') invalidTokens.push(batch[j]!.to);
      });
    }
    return { invalidTokens };
  }
}

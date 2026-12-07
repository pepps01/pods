import { Logger } from '@nestjs/common';
import type { PushMessage, PushPort, PushResult } from './push.port';

/** Development: pushes are written to the log instead of sent. */
export class LogPush implements PushPort {
  private readonly log = new Logger('Push');

  async send(messages: PushMessage[]): Promise<PushResult> {
    for (const m of messages) this.log.log({ to: m.to.slice(0, 24), title: m.title, body: m.body, data: m.data }, 'push (not sent)');
    return { invalidTokens: [] };
  }
}

import { Logger } from '@nestjs/common';
import type { MailerPort, MailMessage } from './mail.port';

/**
 * MAIL_DRIVER=log: nothing is sent; each email is written to the server log instead, so
 * links in it (verify email, reset password) can be opened from there. For deployments
 * with no email provider yet.
 */
export class LogMailer implements MailerPort {
  private readonly log = new Logger('LogMailer');

  async send(m: MailMessage): Promise<void> {
    this.log.log(`email not sent (MAIL_DRIVER=log) | to: ${m.to} | subject: ${m.subject}\n${m.text}`);
  }
}

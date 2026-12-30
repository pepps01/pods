import { createTransport, type Transporter } from 'nodemailer';
import type { MailerPort, MailMessage } from './mail.port';

export class SmtpMailer implements MailerPort {
  private readonly transport: Transporter;

  constructor(
    smtpUrl: string,
    private readonly from: string,
  ) {
    // Short timeouts: a blocked or slow SMTP server must not hold a request for minutes
    // (nodemailer waits 2 minutes by default). Some hosts block outbound SMTP entirely.
    this.transport = createTransport({ url: smtpUrl, connectionTimeout: 10_000, greetingTimeout: 10_000, socketTimeout: 20_000 });
  }

  async send(m: MailMessage): Promise<void> {
    await this.transport.sendMail({ from: this.from, to: m.to, subject: m.subject, text: m.text, html: m.html });
  }
}

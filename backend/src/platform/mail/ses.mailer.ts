import { SendEmailCommand, SESv2Client } from '@aws-sdk/client-sesv2';
import type { MailerPort, MailMessage } from './mail.port';

export interface SesConfig {
  region: string;
  /** Optional: without them the SDK's default chain (env vars, instance role) is used. */
  accessKeyId?: string;
  secretAccessKey?: string;
}

/**
 * Amazon SES (API v2). It is plain HTTPS, so it works on hosts that block outbound SMTP
 * (such as Render's free plan). MAIL_FROM must be a verified SES identity; while the SES
 * account is in the sandbox, recipients must be verified too.
 */
export class SesMailer implements MailerPort {
  private readonly client: SESv2Client;

  constructor(
    config: SesConfig,
    private readonly from: string,
    client?: SESv2Client,
  ) {
    this.client =
      client ??
      new SESv2Client({
        region: config.region,
        ...(config.accessKeyId && config.secretAccessKey
          ? { credentials: { accessKeyId: config.accessKeyId, secretAccessKey: config.secretAccessKey } }
          : {}),
        requestHandler: { requestTimeout: 15_000, connectionTimeout: 10_000 },
      });
  }

  async send(m: MailMessage): Promise<void> {
    await this.client.send(
      new SendEmailCommand({
        FromEmailAddress: this.from,
        Destination: { ToAddresses: [m.to] },
        Content: {
          Simple: {
            Subject: { Data: m.subject, Charset: 'UTF-8' },
            Body: {
              Text: { Data: m.text, Charset: 'UTF-8' },
              ...(m.html ? { Html: { Data: m.html, Charset: 'UTF-8' } } : {}),
            },
          },
        },
      }),
    );
  }
}

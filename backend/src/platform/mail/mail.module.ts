import { Global, Module } from '@nestjs/common';
import { ENV, type Env } from '../config/config.module';
import { BrevoMailer } from './brevo.mailer';
import { LogMailer } from './log.mailer';
import { MAILER, type MailerPort } from './mail.port';
import { SesMailer } from './ses.mailer';
import { SmtpMailer } from './smtp.mailer';

function createMailer(env: Env): MailerPort {
  switch (env.MAIL_DRIVER) {
    case 'smtp':
      return new SmtpMailer(env.SMTP_URL, env.MAIL_FROM);
    case 'brevo':
      return new BrevoMailer(env.BREVO_API_KEY!, env.MAIL_FROM);
    case 'ses':
      return new SesMailer({ region: env.SES_REGION!, accessKeyId: env.SES_ACCESS_KEY_ID, secretAccessKey: env.SES_SECRET_ACCESS_KEY }, env.MAIL_FROM);
    case 'log':
      return new LogMailer();
  }
}

@Global()
@Module({
  providers: [{ provide: MAILER, inject: [ENV], useFactory: createMailer }],
  exports: [MAILER],
})
export class MailModule {}

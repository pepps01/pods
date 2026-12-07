import { Global, Module } from '@nestjs/common';
import { ENV, type Env } from '../config/config.module';
import { MAILER, type MailerPort } from './mail.port';
import { SmtpMailer } from './smtp.mailer';

function createMailer(env: Env): MailerPort {
  switch (env.MAIL_DRIVER) {
    case 'smtp':
      return new SmtpMailer(env.SMTP_URL, env.MAIL_FROM);
    default:
      // The SES / Resend adapter is added in M1 once the provider is confirmed.
      throw new Error(`MAIL_DRIVER=${env.MAIL_DRIVER} is not implemented yet`);
  }
}

@Global()
@Module({
  providers: [{ provide: MAILER, inject: [ENV], useFactory: createMailer }],
  exports: [MAILER],
})
export class MailModule {}

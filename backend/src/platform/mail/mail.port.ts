/**
 * Transactional email port (verify email, password reset, receipts).
 * Adapters: SMTP for Mailpit locally; the production provider is chosen by MAIL_DRIVER
 * (see docs/PROVIDERS.md).
 */
export const MAILER = Symbol('Mailer');

export interface MailMessage {
  to: string;
  subject: string;
  text: string;
  html?: string;
}

export interface MailerPort {
  send(message: MailMessage): Promise<void>;
}

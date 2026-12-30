/**
 * Transactional email port (verify email, password reset, receipts).
 * Adapters, chosen by MAIL_DRIVER: SMTP (Mailpit locally), Amazon SES or Brevo (HTTPS), or log.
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

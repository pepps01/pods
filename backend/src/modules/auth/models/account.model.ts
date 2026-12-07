/** One-time links sent by email (verify email, reset password). Only a hash is stored. */
export type AccountTokenPurpose = 'verify_email' | 'reset_password';

export interface AccountToken {
  id: string;
  userId: string;
  purpose: AccountTokenPurpose;
  email: string;
  expiresAt: Date;
  usedAt: Date | null;
}

export interface NewAccountToken {
  userId: string;
  purpose: AccountTokenPurpose;
  tokenHash: string;
  email: string;
  expiresAt: Date;
}

export const TOKEN_TTL_MS: Record<AccountTokenPurpose, number> = {
  verify_email: 48 * 3600_000,
  reset_password: 3600_000,
};

/** Everything we hold about one person, as plain JSON (NDPR / GDPR access request). */
export type AccountExport = Record<string, unknown>;

export interface MailContent {
  subject: string;
  text: string;
  html: string;
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const layout = (heading: string, body: string, link: string, button: string, footer: string) => `<!doctype html>
<html><body style="margin:0;background:#f6f4f1;font-family:Lato,Helvetica,Arial,sans-serif;color:#121212">
<table width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:32px 16px">
<table width="480" cellpadding="0" cellspacing="0" style="background:#fff;border-radius:16px;padding:32px">
<tr><td style="font-size:22px;font-weight:900;color:#FF5A36;padding-bottom:16px">Pods</td></tr>
<tr><td style="font-size:20px;font-weight:700;padding-bottom:8px">${esc(heading)}</td></tr>
<tr><td style="font-size:15px;line-height:1.5;padding-bottom:24px">${esc(body)}</td></tr>
<tr><td><a href="${esc(link)}" style="display:inline-block;background:#121212;color:#fff;text-decoration:none;font-weight:700;padding:12px 20px;border-radius:999px">${esc(button)}</a></td></tr>
<tr><td style="font-size:12px;color:#6b6b6b;padding-top:24px">${esc(footer)}</td></tr>
</table></td></tr></table></body></html>`;

export const verifyEmailMail = (name: string, link: string): MailContent => {
  const body = `Hi ${name}, confirm this is your email address so you can publish stories and receive earnings.`;
  const footer = 'The link works for 48 hours. If you did not sign up for Pods, ignore this email.';
  return {
    subject: 'Confirm your email for Pods',
    text: `${body}\n\n${link}\n\n${footer}`,
    html: layout('Confirm your email', body, link, 'Confirm email', footer),
  };
};

export const resetPasswordMail = (name: string, link: string): MailContent => {
  const body = `Hi ${name}, someone asked to reset the password for your Pods account. If it was you, choose a new password.`;
  const footer = 'The link works for one hour and only once. If you did not ask for this, ignore this email; your password stays the same.';
  return {
    subject: 'Reset your Pods password',
    text: `${body}\n\n${link}\n\n${footer}`,
    html: layout('Reset your password', body, link, 'Choose a new password', footer),
  };
};

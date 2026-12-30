import type { MailerPort, MailMessage } from './mail.port';

/** Splits `Name <address>` (or a bare address) into its parts. */
export function parseFrom(from: string): { name?: string; email: string } {
  const m = /^\s*(.*?)\s*<([^>]+)>\s*$/.exec(from);
  if (!m) return { email: from.trim() };
  const name = m[1]!.replace(/^"|"$/g, '').trim();
  return name ? { name, email: m[2]!.trim() } : { email: m[2]!.trim() };
}

/**
 * Brevo's transactional email API. It is plain HTTPS, so it works on hosts that block
 * outbound SMTP (such as Render's free plan). The sender address must be verified in Brevo.
 */
export class BrevoMailer implements MailerPort {
  private readonly sender: { name?: string; email: string };

  constructor(
    private readonly apiKey: string,
    from: string,
    private readonly baseUrl = 'https://api.brevo.com/v3',
  ) {
    this.sender = parseFrom(from);
  }

  async send(m: MailMessage): Promise<void> {
    const res = await fetch(`${this.baseUrl}/smtp/email`, {
      method: 'POST',
      headers: { 'api-key': this.apiKey, 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({
        sender: this.sender,
        to: [{ email: m.to }],
        subject: m.subject,
        textContent: m.text,
        ...(m.html ? { htmlContent: m.html } : {}),
      }),
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) {
      const body = (await res.text()).slice(0, 300);
      throw new Error(`Brevo responded ${res.status}: ${body}`);
    }
  }
}

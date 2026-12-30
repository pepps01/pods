import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadEnv } from '../config/env';
import { BrevoMailer, parseFrom } from '../mail/brevo.mailer';
import { LogMailer } from '../mail/log.mailer';
import { SesMailer } from '../mail/ses.mailer';

const base = { DATABASE_URL: 'postgres://x', JWT_SECRET: 'x'.repeat(32), RUN_WORKER_IN_API: 'true' };

afterEach(() => vi.unstubAllGlobals());

describe('parseFrom', () => {
  it('splits a display name and address', () => {
    expect(parseFrom('Pods <hello@example.com>')).toEqual({ name: 'Pods', email: 'hello@example.com' });
    expect(parseFrom('"Pods Team" <a@b.co>')).toEqual({ name: 'Pods Team', email: 'a@b.co' });
  });

  it('accepts a bare address', () => {
    expect(parseFrom(' a@b.co ')).toEqual({ email: 'a@b.co' });
    expect(parseFrom('<a@b.co>')).toEqual({ email: 'a@b.co' });
  });
});

describe('BrevoMailer', () => {
  it('posts the message to the Brevo API with the key', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response('{"messageId":"1"}', { status: 201 }));
    vi.stubGlobal('fetch', fetchMock);
    await new BrevoMailer('key-123', 'Pods <hello@example.com>').send({ to: 'u@example.com', subject: 'Hi', text: 'Body', html: '<p>Body</p>' });

    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe('https://api.brevo.com/v3/smtp/email');
    expect(init.headers['api-key']).toBe('key-123');
    expect(JSON.parse(init.body)).toEqual({
      sender: { name: 'Pods', email: 'hello@example.com' },
      to: [{ email: 'u@example.com' }],
      subject: 'Hi',
      textContent: 'Body',
      htmlContent: '<p>Body</p>',
    });
  });

  it('throws with the status when Brevo refuses', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('{"message":"sender not valid"}', { status: 400 })));
    await expect(new BrevoMailer('k', 'a@b.co').send({ to: 'u@b.co', subject: 's', text: 't' })).rejects.toThrow(/400.*sender not valid/);
  });
});

describe('SesMailer', () => {
  it('sends a simple email from MAIL_FROM', async () => {
    const send = vi.fn().mockResolvedValue({ MessageId: 'm1' });
    const mailer = new SesMailer({ region: 'eu-west-1' }, 'Pods <hello@example.com>', { send } as never);
    await mailer.send({ to: 'u@example.com', subject: 'Hi', text: 'Body', html: '<p>Body</p>' });
    const input = send.mock.calls[0]![0].input;
    expect(input.FromEmailAddress).toBe('Pods <hello@example.com>');
    expect(input.Destination).toEqual({ ToAddresses: ['u@example.com'] });
    expect(input.Content.Simple.Subject.Data).toBe('Hi');
    expect(input.Content.Simple.Body.Text.Data).toBe('Body');
    expect(input.Content.Simple.Body.Html.Data).toBe('<p>Body</p>');
  });
});

describe('mail settings', () => {
  it('requires SES_REGION for the ses driver', () => {
    expect(() => loadEnv({ ...base, MAIL_DRIVER: 'ses' })).toThrow(/SES_REGION/);
    expect(loadEnv({ ...base, MAIL_DRIVER: 'ses', SES_REGION: 'eu-west-1' }).MAIL_DRIVER).toBe('ses');
  });

  it('requires BREVO_API_KEY for the brevo driver', () => {
    expect(() => loadEnv({ ...base, MAIL_DRIVER: 'brevo' })).toThrow(/BREVO_API_KEY/);
    expect(loadEnv({ ...base, MAIL_DRIVER: 'brevo', BREVO_API_KEY: 'k' }).MAIL_DRIVER).toBe('brevo');
  });

  it('accepts the log driver and it never throws', async () => {
    expect(loadEnv({ ...base, MAIL_DRIVER: 'log' }).MAIL_DRIVER).toBe('log');
    await expect(new LogMailer().send({ to: 'u@b.co', subject: 's', text: 't' })).resolves.toBeUndefined();
  });
});

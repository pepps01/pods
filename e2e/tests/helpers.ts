import { expect, type Page } from '@playwright/test';

export const MAILPIT = process.env.MAILPIT_URL ?? 'http://localhost:8025';

/** A fresh, unique person for each test run. */
export function person(tag: string) {
  const id = `${tag}${Date.now().toString(36)}${Math.floor(Math.random() * 1e4)}`.toLowerCase();
  return { name: `E2E ${tag}`, username: id.slice(0, 20), email: `${id}@e2e.pods.test`, password: 'e2e-password-123' };
}

export async function signUp(page: Page, p: ReturnType<typeof person>) {
  await page.goto('/signup');
  await page.getByLabel('Name', { exact: true }).fill(p.name);
  await page.getByLabel('Username').fill(p.username);
  await page.getByLabel('Email').fill(p.email);
  await page.getByLabel('Password').fill(p.password);
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page).toHaveURL(/\/$/);
}

/** The newest link of a kind sent to this address (Mailpit catches all local mail). */
export async function mailedLink(page: Page, to: string, path: '/verify-email' | '/reset-password'): Promise<string> {
  for (let i = 0; i < 20; i++) {
    const list = await (await page.request.get(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:${to}`)}`)).json();
    for (const m of list.messages ?? []) {
      const msg = await (await page.request.get(`${MAILPIT}/api/v1/message/${m.ID}`)).json();
      const link = new RegExp(`https?://[^\\s"]+${path}\\?token=[\\w-]+`).exec(msg.Text ?? '')?.[0];
      if (link) return new URL(link).pathname + new URL(link).search;
    }
    await page.waitForTimeout(500);
  }
  throw new Error(`no ${path} email for ${to}`);
}

/** Signs up, confirms the email and switches on creator mode. */
export async function newCreator(page: Page, tag = 'writer') {
  const p = person(tag);
  await signUp(page, p);
  await page.goto(await mailedLink(page, p.email, '/verify-email'));
  await expect(page.getByRole('heading', { name: 'Email confirmed' })).toBeVisible();
  await page.goto('/profile');
  await page.getByRole('button', { name: 'Become a creator' }).click();
  await expect(page).toHaveURL(/\/studio/);
  return p;
}

export async function writeAndPublish(page: Page, title: string, text: string) {
  await page.goto('/studio/new');
  await page.getByPlaceholder('Story title').fill(title);
  await page.getByPlaceholder('Once upon a time…').fill(text);
  await page.getByRole('button', { name: 'Publish now' }).click();
  await expect(page.getByRole('button', { name: 'Copy share link' })).toBeVisible();
}

/** A paragraph sized so the segmenter gives it exactly one segment (about 130 characters; target is 220). */
export const para = (first: string) =>
  `${first} ${'The street was quiet and the lamps hummed while the water kept rising slowly over the old stones. '.trim()}`;

import { expect, type Page, test } from '@playwright/test';
import { person, signUp } from './helpers';

/** The resolved mode on <html>, read in the page. */
const theme = (page: Page) => page.locator('html').getAttribute('data-theme');

test('dark mode follows the system and can be chosen in settings', async ({ browser }) => {
  const context = await browser.newContext({ colorScheme: 'dark' });
  const page = await context.newPage();
  await page.goto('/login');
  expect(await theme(page)).toBe('dark'); // "System" by default

  await signUp(page, person('dark'));
  await page.goto('/profile');
  await page.getByRole('radio', { name: 'Light' }).click();
  await expect(page.getByRole('radio', { name: 'Light' })).toHaveAttribute('aria-checked', 'true');
  expect(await theme(page)).toBe('light');

  await page.reload(); // the choice is remembered and applied before paint
  expect(await theme(page)).toBe('light');

  await page.getByRole('radio', { name: 'Dark' }).click();
  await page.emulateMedia({ colorScheme: 'light' });
  expect(await theme(page)).toBe('dark'); // an explicit choice beats the system

  await page.getByRole('radio', { name: 'System' }).click();
  expect(await theme(page)).toBe('light');
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect.poll(() => theme(page)).toBe('dark'); // follows system changes live
  await context.close();
});

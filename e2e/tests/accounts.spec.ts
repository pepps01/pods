import { expect, test } from '@playwright/test';
import { mailedLink, newCreator, person, signUp } from './helpers';

test('sign up, confirm the email, become a creator @mobile', async ({ page }) => {
  await newCreator(page, 'acct');
  await expect(page.getByRole('heading', { name: 'Studio' })).toBeVisible();
});

test('reset a forgotten password', async ({ page, context }) => {
  const p = person('reset');
  await signUp(page, p);
  await context.clearCookies();
  await page.goto('/login');
  await page.getByRole('link', { name: 'Forgot password?' }).click();
  await expect(page.getByRole('heading', { name: 'Forgot your password?' })).toBeVisible();
  await page.getByLabel('Email').fill(p.email);
  await page.getByRole('button', { name: 'Send link' }).click();
  await expect(page.getByText('a link is on its way')).toBeVisible();

  await page.goto(await mailedLink(page, p.email, '/reset-password'));
  await page.getByLabel('New password').fill('a-brand-new-pass-1');
  await page.getByLabel('Type it again').fill('a-brand-new-pass-1');
  await page.getByRole('button', { name: 'Change password' }).click();
  await expect(page.getByRole('heading', { name: 'Password changed' })).toBeVisible();

  await page.goto('/login');
  await page.getByLabel('Email').fill(p.email);
  await page.getByLabel('Password', { exact: true }).fill('a-brand-new-pass-1');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/$/);
});

test('edit the profile and delete the account', async ({ page }) => {
  const p = person('del');
  await signUp(page, p);
  await page.goto('/profile');
  await page.getByLabel('Bio').fill('I read on the bus.');
  await page.getByRole('button', { name: 'Save profile' }).click();
  await expect(page.getByText('Saved.')).toBeVisible();

  await page.getByRole('button', { name: 'Delete my account…' }).click();
  await page.getByLabel('Password', { exact: true }).fill(p.password);
  await page.getByRole('button', { name: 'Delete forever' }).click();
  await expect(page).toHaveURL(/\/$/);
  await page.goto(`/u/${p.username}`);
  await expect(page.getByRole('heading', { name: '404' })).toBeVisible();
});

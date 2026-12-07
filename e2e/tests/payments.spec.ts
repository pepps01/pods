import { expect, test } from '@playwright/test';
import { newCreator, para, person, signUp, writeAndPublish } from './helpers';

// Needs the API on the fake payment provider.
test('unlock a paid story with the test checkout', async ({ browser }) => {
  const writer = await browser.newPage();
  await newCreator(writer, 'sell');
  await writeAndPublish(writer, `Paid ${Date.now()}`, ['Free opening.', 'Paid middle.', 'Paid ending.'].map(para).join('\n\n'));
  await writer.getByRole('radio', { name: /Free preview, then paid/ }).check();
  await writer.getByLabel('Price (₦)').fill('200');
  await writer.getByLabel('Free segments').fill('1');
  await writer.getByRole('button', { name: 'Save pricing' }).click();
  const link = await writer.getByRole('link', { name: /Open in reader/ }).getAttribute('href');

  const reader = await browser.newPage();
  await signUp(reader, person('buy'));
  await reader.goto(link!);
  await reader.getByRole('button', { name: 'Next segment' }).click();
  await reader.getByRole('button', { name: /Unlock for/ }).click();
  await reader.getByRole('button', { name: 'Pay (test)' }).click();
  await expect(reader.getByText('Paid middle.')).toBeVisible({ timeout: 20_000 });
});

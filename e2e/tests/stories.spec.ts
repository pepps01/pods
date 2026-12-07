import { expect, test } from '@playwright/test';
import { newCreator, para, person, signUp, writeAndPublish } from './helpers';

const STORY = ['The rain came early that year.', 'Ada counted the drops on the window.', 'By morning, the river had moved.'].map(para).join('\n\n');

test('publish a story, read it, and resume where you stopped', async ({ browser }) => {
  const writer = await browser.newPage();
  await newCreator(writer, 'pub');
  const title = `Rain ${Date.now()}`;
  await writeAndPublish(writer, title, STORY);
  const link = await writer.getByRole('link', { name: /Open in reader/ }).getAttribute('href');

  const reader = await browser.newPage();
  await signUp(reader, person('rdr'));
  await reader.goto(link!);
  await expect(reader.getByText('The rain came early that year.')).toBeVisible();
  await reader.getByRole('button', { name: 'Next segment' }).click();
  await expect(reader.getByText('Ada counted the drops on the window.')).toBeVisible();
  await reader.waitForTimeout(2500); // progress is saved after a short pause
  await reader.goto(link!);
  await expect(reader.getByText('Ada counted the drops on the window.')).toBeVisible();
});

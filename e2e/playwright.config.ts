import { defineConfig, devices } from '@playwright/test';

/**
 * Runs against a stack that is already up (`pnpm infra:up`, migrations, `pnpm dev`, worker).
 * The API must use PAYMENT_PROVIDER=fake and EARNINGS_PENDING_DAYS=0 for the money specs, and
 * RATE_LIMIT_MULTIPLIER=20 or so: each run signs up about 8 accounts from one IP (limit 10/hour).
 */
export default defineConfig({
  testDir: './tests',
  timeout: 60_000,
  fullyParallel: false,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: process.env.WEB_URL ?? 'http://localhost:3000',
    trace: 'retain-on-failure',
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'] } },
    { name: 'mobile', use: { ...devices['Pixel 7'] }, grep: /@mobile/ },
  ],
});

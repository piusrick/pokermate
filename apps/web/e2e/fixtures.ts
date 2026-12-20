import { test as base } from '@playwright/test';

/**
 * Adds `pageErrors`: every uncaught page error and console error during the test.
 * Unless a test sets `firstRun: true`, the e2e build skips the first-run screens (18+ already
 * confirmed), so each test starts at the screen it is about.
 */
export const test = base.extend<{ pageErrors: string[]; firstRun: boolean }>({
  firstRun: [false, { option: true }],
  page: async ({ page, firstRun }, provide) => {
    if (!firstRun) {
      await page.addInitScript(() => localStorage.setItem('pokermate.e2e.adult', '1'));
    }
    await provide(page);
  },
  pageErrors: async ({ page }, provide) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text());
    });
    await provide(errors);
  },
});

export { expect } from '@playwright/test';

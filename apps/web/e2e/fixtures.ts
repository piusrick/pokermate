import { test as base } from '@playwright/test';

/** Adds `pageErrors`: every uncaught page error and console error during the test. */
export const test = base.extend<{ pageErrors: string[] }>({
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

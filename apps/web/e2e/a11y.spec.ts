import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { playHands, SCREENS } from './helpers';

export async function withHistory(page: Page): Promise<void> {
  await playHands(page, 3);
}

async function seriousIssues(page: Page) {
  const result = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  return result.violations
    .filter((v) => v.impact === 'serious' || v.impact === 'critical')
    .map(
      (v) =>
        `${v.id}: ${v.nodes
          .map((n) => n.target.join(' '))
          .slice(0, 3)
          .join(' | ')}`,
    );
}

for (const theme of ['Light', 'Dark'] as const) {
  test(`axe: no serious or critical issues on every screen (${theme.toLowerCase()})`, async ({
    page,
  }) => {
    test.setTimeout(240_000);
    await withHistory(page);
    await page.goto('/settings');
    await page.getByRole('button', { name: theme, exact: true }).click();
    const found: string[] = [];
    for (const path of SCREENS) {
      await page.goto(path);
      await expect(page.locator('main h1, main h2').first()).toBeVisible();
      await page.waitForTimeout(300); // let entry animations finish before checking contrast
      for (const issue of await seriousIssues(page)) found.push(`${path} ${issue}`);
    }
    expect(found).toEqual([]);
  });
}

test('every card and action has a screen-reader label in Simplified and Traditional Chinese', async ({
  page,
}) => {
  test.setTimeout(240_000);
  await playHands(page, 2);
  const found: string[] = [];
  for (const label of ['简体中文', '繁體中文']) {
    await page.goto('/settings');
    await page.getByRole('button', { name: label }).click();
    for (const path of [
      '/play/table',
      '/drills/preflop',
      '/drills/ranges',
      '/drills/spot',
      '/stats',
    ]) {
      await page.goto(path);
      await expect(page.locator('main h1, main h2').first()).toBeVisible();
      await page.waitForTimeout(300);
      for (const issue of await seriousIssues(page)) found.push(`${label} ${path} ${issue}`);
    }
    // Every card on the table is named.
    await page.goto('/play/table');
    const unnamed = await page
      .locator('[data-card]')
      .evaluateAll((els) => els.filter((e) => !e.getAttribute('aria-label')).length);
    expect(unnamed).toBe(0);
  }
  expect(found).toEqual([]);
});

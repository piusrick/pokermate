import { readFile } from 'node:fs/promises';
import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { cutOff, seriousIssues, startFastGame, waitForHero } from './helpers';

/** Every stored drill answer, read from IndexedDB in the page. */
async function attempts(page: Page) {
  return page.evaluate(
    () =>
      new Promise<{ correct: boolean | string; coachMode: string }[]>((resolve, reject) => {
        const open = indexedDB.open('pokermate');
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const all = open.result
            .transaction('drillAttempts', 'readonly')
            .objectStore('drillAttempts')
            .getAll();
          all.onsuccess = () => resolve(all.result as never);
          all.onerror = () => reject(all.error);
        };
      }),
  );
}

async function quick20(page: Page, coach: 'Always show' | 'Off') {
  await page.goto('/drills');
  await page.getByRole('link', { name: 'Open preflop trainer' }).click();
  await page.getByRole('button', { name: 'Quick 20' }).click();
  await page.getByRole('button', { name: 'Start' }).click();
  await page.getByLabel('Coach mode').selectOption({ label: coach });
  for (let i = 0; i < 20; i++) {
    await expect(page.getByTestId('drill-spot')).toBeVisible();
    // Alternate between the first and last answer so the score is a mix.
    const buttons = page.getByRole('group', { name: 'Your action' }).getByRole('button');
    await (i % 2 ? buttons.last() : buttons.first()).click();
    await expect(page.getByTestId('drill-feedback')).toBeVisible();
    await expect(page.getByTestId('range-grid').locator('[data-highlight="true"]')).toHaveCount(1);
    if (coach === 'Off') await expect(page.getByTestId('coach-advice')).toHaveCount(0);
    else await expect(page.getByTestId('coach-reason')).toBeVisible();
    await page.keyboard.press('Enter');
  }
  await expect(page.getByTestId('drill-result')).toBeVisible();
  const stored = await attempts(page);
  expect(stored).toHaveLength(20);
  expect(new Set(stored.map((a) => a.coachMode))).toEqual(
    new Set([coach === 'Off' ? 'off' : 'always']),
  );
  const right = stored.filter((a) => a.correct === true).length;
  await expect(page.getByTestId('drill-correct')).toHaveText(String(right));
  await expect(page.getByTestId('drill-accuracy')).toHaveText(
    `${Math.round((right / 20) * 1000) / 10}%`,
  );
  // The hub shows the same accuracy.
  await page
    .getByRole('link', { name: /Drills/ })
    .first()
    .click();
  await expect(page.getByTestId('hub-answered')).toHaveText('20');
  await expect(page.getByTestId('hub-accuracy')).toHaveText(
    `${Math.round((right / 20) * 1000) / 10}%`,
  );
}

test('Quick 20 preflop drill with the coach on; accuracy shown matches stored attempts', async ({
  page,
  pageErrors,
}) => {
  await quick20(page, 'Always show');
  expect(pageErrors).toEqual([]);
});

test('Quick 20 preflop drill with the coach off; accuracy shown matches stored attempts', async ({
  page,
  pageErrors,
}) => {
  await quick20(page, 'Off');
  expect(pageErrors).toEqual([]);
});

test('play a hand at the bot table with the coach on: suggestion shown on every hero turn', async ({
  page,
  pageErrors,
}) => {
  await startFastGame(page);
  await page.getByLabel('Coach mode').selectOption({ label: 'Always show' });
  let turns = 0;
  // A hand where the hero never acts (a walk in the big blind) does not count; deal another.
  for (let hand = 0; hand < 5 && turns === 0; hand++) {
    if (hand > 0) await page.getByRole('button', { name: 'Next hand' }).click();
    while ((await waitForHero(page)) === 'turn') {
      await expect(page.getByTestId('coach-suggestion')).toBeVisible();
      await expect(page.getByTestId('coach-reason')).not.toBeEmpty();
      turns++;
      // Check when free, otherwise fold, to keep the hand short.
      const bar = page.getByTestId('action-bar');
      const check = bar.getByRole('button', { name: /^Check/ });
      if (await check.isVisible()) await check.click();
      else await bar.getByRole('button', { name: /^Fold/ }).click();
    }
  }
  expect(turns).toBeGreaterThan(0);
  expect(pageErrors).toEqual([]);
});

test('range pack export then import gives the same pack', async ({ page, pageErrors }) => {
  await page.goto('/drills/ranges');
  await expect(page.getByRole('heading', { name: 'UTG open' })).toBeVisible();
  // Make an edit so the pack is not just the built-in file.
  await page.getByRole('slider').fill('0.5');
  await page.getByTestId('range-grid').getByRole('button', { name: /^72o:/ }).click();
  await expect(page.getByRole('button', { name: 'Reset to starter' })).toBeEnabled();
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export JSON' }).click();
  const file = await (await download).path();
  const exported = JSON.parse(await readFile(file, 'utf8')) as { charts: unknown[] };
  // Reset, then import the exported file: the pack comes back exactly.
  await page.getByRole('button', { name: 'Reset to starter' }).click();
  await expect(page.getByRole('button', { name: 'Reset to starter' })).toBeDisabled();
  await page.getByTestId('import-json').setInputFiles(file);
  await expect(page.getByText(/^Imported "/)).toBeVisible();
  const stored = await page.evaluate(
    () =>
      new Promise<unknown>((resolve, reject) => {
        const open = indexedDB.open('pokermate');
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const all = open.result.transaction('ranges', 'readonly').objectStore('ranges').getAll();
          all.onsuccess = () => {
            const [p] = all.result as Record<string, unknown>[];
            delete p!.updatedAt;
            resolve(p);
          };
        };
      }),
  );
  expect(stored).toEqual(exported);
  expect(pageErrors).toEqual([]);
});

test('odds drills: answer one of each type', async ({ page, pageErrors }) => {
  for (const name of ['Outs', 'Pot odds', 'Equity', 'Rule of 2 and 4', 'Combinations']) {
    await page.goto('/drills/odds');
    await page.getByRole('button', { name, exact: true }).click();
    await page.getByRole('button', { name: 'Start' }).click();
    await expect(page.getByTestId('odds-question')).toBeVisible();
    await page.getByRole('spinbutton').fill('10');
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('drill-feedback')).toBeVisible();
    await expect(page.getByTestId('odds-expected')).toContainText('Answer:');
    await expect(page.getByTestId('coach-advice')).toBeVisible();
  }
  await page.goto('/drills');
  await expect(page.getByTestId('drill-card-odds')).toContainText('5');
  expect(pageErrors).toEqual([]);
});

for (const device of ['computer', 'phone'] as const)
  test(`Quick 20 postflop from start to score, on a ${device}`, async ({ page, pageErrors }) => {
    test.setTimeout(120_000);
    if (device === 'phone') await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/drills');
    await page.getByRole('link', { name: 'Open postflop trainer' }).click();
    await page.getByRole('button', { name: 'Start' }).click();
    for (let i = 0; i < 20; i++) {
      await expect(page.getByText(`Question ${i + 1} of 20`)).toBeVisible();
      await expect(page.getByTestId('coach-advice')).toHaveCount(0);
      const buttons = page.getByRole('group', { name: 'Your action' }).getByRole('button');
      if (i === 0) {
        expect(await cutOff(page)).toEqual([]);
        expect(await seriousIssues(page)).toEqual([]);
      }
      await (i % 2 ? buttons.last() : buttons.first()).click();
      await expect(page.getByTestId('drill-feedback')).toBeVisible();
      await expect(page.getByTestId('coach-reason')).toBeVisible();
      if (i === 0) {
        expect(await cutOff(page)).toEqual([]);
        expect(await seriousIssues(page)).toEqual([]);
      }
      await page.getByRole('button', { name: /^(Next|See results)/ }).click();
    }
    await expect(page.getByTestId('drill-result')).toBeVisible();
    const stored = await attempts(page);
    expect(stored).toHaveLength(20);
    const right = stored.filter((a) => a.correct === true).length;
    await expect(page.getByTestId('drill-accuracy')).toHaveText(
      `${Math.round((right / 20) * 1000) / 10}%`,
    );
    expect(pageErrors).toEqual([]);
  });

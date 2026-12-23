import { expect, test } from './fixtures';
import {
  heroCards,
  oneDecimal,
  overlapping,
  startFastGame,
  storedHands,
  waitForHero,
} from './helpers';

test('play 20 hands of 6-max at fastest bot speed with no errors; session summary totals match the stored hands', async ({
  page,
  pageErrors,
}) => {
  await startFastGame(page);
  let finished = 0;
  let decisions = 0;
  while (finished < 20) {
    const state = await waitForHero(page);
    if (state === 'turn') {
      // Mostly check or call; fold now and then.
      await page.keyboard.press(decisions++ % 4 === 3 ? 'f' : 'c');
      await page.waitForTimeout(20);
      continue;
    }
    finished++;
    if (finished < 20) await page.getByRole('button', { name: 'Next hand' }).click();
  }
  await page.getByRole('button', { name: 'End session' }).click();
  await page.waitForURL('**/play/summary/*');

  await expect(page.getByTestId('summary-hands')).toHaveText('20');
  const hands = (await storedHands(page)).filter((h) => !h.isReplay);
  expect(hands).toHaveLength(20);
  const netBb = oneDecimal(hands.reduce((a, h) => a + h.netHero / h.bigBlind, 0));
  const shown = (await page.getByTestId('summary-net').textContent())!
    .replace('bb', '')
    .replace('+', '');
  expect(Number(shown)).toBe(netBb);
  expect(pageErrors).toEqual([]);
});

test('refresh mid-hand resumes the same hand', async ({ page, pageErrors }) => {
  await startFastGame(page);
  // Find a hand where it's the hero's turn.
  while ((await waitForHero(page)) === 'done') {
    await page.getByRole('button', { name: 'Next hand' }).click();
  }
  const cards = await heroCards(page);
  const log = await page.locator('#hand-log-title + ol').textContent();
  expect(cards).toHaveLength(2);
  await page.reload();
  expect(await waitForHero(page)).toBe('turn');
  expect(await heroCards(page)).toEqual(cards);
  await expect(page.locator('#hand-log-title + ol')).toHaveText(log!);
  expect(pageErrors).toEqual([]);
});

test('keyboard-only: play a full hand using shortcuts', async ({ page, pageErrors }) => {
  await startFastGame(page);
  while ((await waitForHero(page)) === 'done') await page.keyboard.press('Enter');
  // Raise with a preset and Enter, then check or call to the end.
  await page.keyboard.press('r');
  await page.keyboard.press('2');
  await page.keyboard.press('Enter');
  while ((await waitForHero(page)) === 'turn') {
    await page.keyboard.press('c');
    await page.waitForTimeout(20);
  }
  await expect(page.getByTestId('hand-result')).toBeVisible();
  const log = await page.locator('#hand-log-title + ol').textContent();
  expect(log).toMatch(/You (raise to|bet|are all-in)/);
  // Enter deals the next hand.
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('hand-result')).toBeHidden();
  expect(pageErrors).toEqual([]);
});

test('Play setup: leaving while the table screen is still being fetched is not an error', async ({
  page,
  pageErrors,
}) => {
  // Cut the early fetch off, as a browser does when you move to another page.
  let cut = 0;
  await page.route(/\/TableScreen-[^/]+\.js$/, (route) => {
    cut++;
    return route.abort();
  });
  await page.goto('/play');
  await expect(page.getByRole('button', { name: 'Start game' })).toBeVisible();
  await expect.poll(() => cut).toBeGreaterThan(0);
  await page.waitForTimeout(300);
  expect(pageErrors.filter((e) => !/Failed to load resource/.test(e))).toEqual([]);
});

test('Play 8-max on Home deals a table of eight; the buttons are in view on a laptop screen', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  await page.getByRole('button', { name: 'Play 8-max' }).click();
  await page.waitForURL('**/play/table');
  await expect(page.locator('[data-testid^="seat-"]')).toHaveCount(8);
  await waitForHero(page);
  const box = (await page.getByTestId('action-area').getByRole('button').last().boundingBox())!;
  expect(box.y + box.height).toBeLessThanOrEqual(900);
});

for (const [seats, width, height] of [
  [8, 1366, 768],
  [8, 1280, 720],
  [8, 1024, 768],
  [9, 1366, 768],
  [10, 1280, 720],
] as const)
  test(`${seats} seats on a ${width} px wide computer: no seat overlaps another seat, the dealer or the board`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    await page.goto('/play');
    await page.getByLabel(/Bot speed/).focus();
    await page.keyboard.press('Home');
    await page.getByRole('button', { name: `${seats}-max`, exact: true }).click();
    await page.getByRole('button', { name: 'Start game' }).click();
    await page.waitForURL('**/play/table');
    await waitForHero(page);
    await page.waitForTimeout(1500); // the deal animation
    expect(await overlapping(page)).toEqual([]);
  });

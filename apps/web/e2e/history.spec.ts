import { readFile } from 'node:fs/promises';
import { expect, test } from './fixtures';
import { oneDecimal, playHands, storedHands } from './helpers';

test('play 5 hands, open History, open a hand, step through it to the river and back', async ({
  page,
  pageErrors,
}) => {
  await playHands(page, 5);
  await page.getByRole('link', { name: 'History' }).click();
  await expect(page.getByTestId('history-row')).toHaveCount(5);
  // Open hands, newest first, until one reaches the river (play more if none did).
  const rows = page.getByTestId('history-row');
  let opened = false;
  for (let i = 0; i < 5 && !opened; i++) {
    const board = await rows.nth(i).locator('td').nth(4).textContent();
    if ((board ?? '').trim().split(' ').length === 5) {
      await rows.nth(i).getByRole('link', { name: 'Replay' }).click();
      opened = true;
    }
  }
  if (!opened) await rows.first().getByRole('link', { name: 'Replay' }).click();
  await expect(page.getByRole('heading', { name: 'Hand replayer' })).toBeVisible();
  const stepText = page.getByTestId('replay-step');
  await expect(stepText).toHaveText(/^Step 0 of \d+$/);
  const total = Number((await stepText.textContent())!.match(/of (\d+)/)![1]);
  const board = page.getByTestId('board').locator('[data-card]');
  await expect(board).toHaveCount(0);
  // Step forward with the arrow key to the end, watching the board grow.
  let seen = 0;
  for (let i = 0; i < total; i++) {
    await page.keyboard.press('ArrowRight');
    seen = Math.max(seen, await board.count());
  }
  await expect(stepText).toHaveText(`Step ${total} of ${total}`);
  if (opened) {
    expect(seen).toBe(5);
    await page.getByRole('button', { name: 'River' }).click();
    await expect(board).toHaveCount(5);
    // River jumps to the start of the river. That can already be the last step (an all-in
    // before the river), where Go to end is disabled; otherwise go back to the end.
    const end = page.getByRole('button', { name: 'Go to end' });
    if (await end.isEnabled()) await end.click();
    await expect(stepText).toHaveText(`Step ${total} of ${total}`);
  }
  // And back to the start: one step with the Back button, the rest with the arrow key.
  await page.getByRole('button', { name: '← Back' }).click();
  await expect(stepText).toHaveText(`Step ${total - 1} of ${total}`);
  for (let i = 1; i < total; i++) await page.keyboard.press('ArrowLeft');
  await expect(stepText).toHaveText(`Step 0 of ${total}`);
  await expect(board).toHaveCount(0);
  expect(pageErrors).toEqual([]);
});

test('tag and note a hand, filter by the tag, export JSON', async ({ page, pageErrors }) => {
  await playHands(page, 3);
  await page.goto('/history');
  await page.getByTestId('history-row').nth(1).getByRole('link', { name: 'Replay' }).click();
  await page.getByLabel('New tag').fill('review me');
  await page.getByRole('button', { name: 'Add' }).click();
  await expect(page.getByRole('button', { name: 'Remove tag review me' })).toBeVisible();
  await page.getByLabel('Notes').fill('Check the turn sizing');
  await page.getByRole('button', { name: 'Save notes' }).click();
  await expect(page.getByText('Saved')).toBeVisible();

  await page.getByRole('link', { name: 'Back to history' }).click();
  await expect(page.getByTestId('history-row')).toHaveCount(3);
  await page.getByLabel('Tag', { exact: true }).selectOption('review me');
  await expect(page.getByTestId('history-row')).toHaveCount(1);
  await page.getByLabel('Tag', { exact: true }).selectOption('');
  await page.getByLabel('Search tags and notes').fill('turn sizing');
  await expect(page.getByTestId('history-row')).toHaveCount(1);

  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export JSON' }).click();
  const file = await download;
  expect(file.suggestedFilename()).toMatch(/^pokermate-hands-.*\.json$/);
  const data = JSON.parse(await readFile((await file.path())!, 'utf8')) as {
    app: string;
    hands: { tags: string[]; notes: string }[];
  };
  expect(data.app).toBe('PokerMate');
  expect(data.hands).toHaveLength(1);
  expect(data.hands[0]).toMatchObject({ tags: ['review me'], notes: 'Check the turn sizing' });
  expect(pageErrors).toEqual([]);
});

test('stats screen numbers match the stored hands after a 20-hand session', async ({
  page,
  pageErrors,
}) => {
  await playHands(page, 20);
  await page.getByRole('link', { name: 'Stats' }).click();
  const hands = (await storedHands(page)).filter((h) => !h.isReplay);
  expect(hands).toHaveLength(20);
  const net = hands.reduce((a, h) => a + h.netHero, 0);
  const netBb = oneDecimal(net / 300);
  const fmt = new Intl.NumberFormat('en').format(Math.abs(net));
  const sign = net > 0 ? '+' : net < 0 ? '-' : '';
  await expect(page.getByTestId('stats-hands')).toHaveText('20');
  await expect(page.getByTestId('stats-net')).toHaveText(
    `${sign}${fmt} (${sign}${Math.abs(netBb)}bb)`,
  );
  const per100 = oneDecimal((net / 300 / 20) * 100);
  await expect(page.getByTestId('stats-bbPer100')).toHaveText(`${per100 > 0 ? '+' : ''}${per100}`);
  // The chart ends at the same running total.
  const points = (await page.getByTestId('winnings-chart').getAttribute('data-points'))!.split(',');
  expect(points).toHaveLength(21);
  expect(Number(points.at(-1))).toBe(net);
  expect(pageErrors).toEqual([]);
});

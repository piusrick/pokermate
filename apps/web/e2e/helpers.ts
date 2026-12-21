import { expect, type Page } from '@playwright/test';

/** Start a 6-max game from Play setup with bots acting instantly. */
export async function startFastGame(page: Page): Promise<void> {
  await page.goto('/play');
  const speed = page.getByLabel(/Bot speed/);
  await speed.focus();
  await page.keyboard.press('Home'); // 0 seconds
  await expect(page.getByText('Bot speed: 0 s')).toBeVisible();
  await page.getByRole('button', { name: 'Start game' }).click();
  await page.waitForURL('**/play/table');
}

/** Wait until it is the hero's turn or the hand is over; returns which. */
export async function waitForHero(page: Page): Promise<'turn' | 'done'> {
  const bar = page.getByTestId('action-bar');
  const result = page.getByTestId('hand-result');
  await expect(bar.or(result)).toBeVisible({ timeout: 30_000 });
  return (await result.isVisible()) ? 'done' : 'turn';
}

export async function heroCards(page: Page): Promise<string[]> {
  return page
    .getByTestId('seat-0')
    .locator('[data-card]')
    .evaluateAll((els) => els.map((e) => e.getAttribute('data-card') ?? ''));
}

/** Read every stored hand from IndexedDB in the page. */
export async function storedHands(page: Page) {
  return page.evaluate(
    () =>
      new Promise<{ netHero: number; bigBlind: number; isReplay: boolean }[]>((resolve, reject) => {
        const open = indexedDB.open('pokermate');
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const tx = open.result.transaction('hands', 'readonly');
          const all = tx.objectStore('hands').getAll();
          all.onsuccess = () =>
            resolve(
              (
                all.result as {
                  netResult: Record<number, number>;
                  heroSeat: number;
                  bigBlind: number;
                  isReplay: boolean;
                }[]
              ).map((h) => ({
                netHero: h.netResult[h.heroSeat] ?? 0,
                bigBlind: h.bigBlind,
                isReplay: h.isReplay,
              })),
            );
          all.onerror = () => reject(all.error);
        };
      }),
  );
}

/** Play `count` hands from a fresh game: mostly check or call, fold now and then. */
export async function playHands(page: Page, count: number): Promise<void> {
  await startFastGame(page);
  let finished = 0;
  let decisions = 0;
  let stuck = 0;
  while (finished < count) {
    if ((await waitForHero(page)) === 'turn') {
      // A real hand has far fewer hero decisions; fail with the table's state instead of hanging.
      if (++stuck > 60) {
        const bar = await page.getByTestId('action-bar').innerText();
        const log = await page
          .getByRole('region', { name: 'Hand log' })
          .innerText()
          .catch(() => '(no log)');
        throw new Error(`Hero key presses had no effect.\nAction bar: ${bar}\nHand log: ${log}`);
      }
      await page.keyboard.press(decisions++ % 4 === 3 ? 'f' : 'c');
      await page.waitForTimeout(20);
      continue;
    }
    finished++;
    stuck = 0;
    if (finished < count) await page.getByRole('button', { name: 'Next hand' }).click();
  }
}

/** One decimal place, half away from zero, the way the app shows big blinds. */
export function oneDecimal(x: number): number {
  const r = Math.round(Math.abs(x) * 10 + 1e-7) / 10;
  return x < 0 ? -r : r;
}

/** Every screen, with a game in progress and some history so nothing is empty. */
export const SCREENS = [
  '/',
  '/play',
  '/play/table',
  '/rooms',
  '/drills',
  '/drills/preflop',
  '/drills/odds',
  '/drills/ranges',
  '/drills/equity',
  '/drills/spot',
  '/history',
  '/stats',
  '/settings',
  '/settings/about',
];

/** The saved settings record, read straight from IndexedDB. */
export async function storedSettings(page: Page): Promise<Record<string, unknown>> {
  return page.evaluate(
    () =>
      new Promise<Record<string, unknown>>((resolve, reject) => {
        const open = indexedDB.open('pokermate');
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const get = open.result
            .transaction('settings', 'readonly')
            .objectStore('settings')
            .get('settings');
          get.onsuccess = () => {
            open.result.close();
            resolve((get.result as Record<string, unknown> | undefined) ?? {});
          };
          get.onerror = () => reject(get.error);
        };
      }),
  );
}

/** Wait until a saved setting has been written, so a reload or new page sees it. */
export async function settingSaved(
  page: Page,
  check: (s: Record<string, unknown>) => boolean,
): Promise<void> {
  await expect.poll(async () => check(await storedSettings(page))).toBe(true);
}

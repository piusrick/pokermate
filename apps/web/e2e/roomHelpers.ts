import type { Browser, BrowserContextOptions, Page } from '@playwright/test';
import { expect } from './fixtures';

/**
 * Private-room helpers for the end-to-end tests. Rooms run against a real room server (started by
 * playwright.config.ts, /ws passed on by `vite preview`); each player is a separate browser
 * context, so each has its own key and storage.
 */

export async function player(
  browser: Browser,
  lang?: string,
  options: BrowserContextOptions = { viewport: { width: 1280, height: 900 } },
): Promise<Page> {
  const context = await browser.newContext(options);
  await context.addInitScript((language) => {
    localStorage.setItem('pokermate.e2e.adult', '1');
    if (language) localStorage.setItem('pokermate.lang', language);
  }, lang ?? null);
  return context.newPage();
}

/** Every server message a page receives, to check what was never sent to it. */
export function framesOf(page: Page): string[] {
  const frames: string[] = [];
  page.on('websocket', (ws) => ws.on('framereceived', (f) => frames.push(String(f.payload))));
  return frames;
}

export async function createRoom(host: Page, nickname: string): Promise<string> {
  await host.goto('/rooms');
  await host.getByRole('button', { name: /^Create a room/ }).click();
  const form = host.locator('form[aria-labelledby=create-title]');
  await form.getByLabel('Your nickname').fill(nickname);
  await form.getByRole('button', { name: 'Create room' }).click();
  await expect(host.getByTestId('room-code')).toBeVisible();
  await expect(host).toHaveURL(/\/rooms\/[A-Z2-9]{6}$/);
  await host.getByRole('button', { name: 'Sit in seat 1', exact: true }).click();
  await expect(host.getByRole('button', { name: 'Sit out' })).toBeVisible();
  return host.url().slice(-6);
}

/** Open the share link, fill the join box (the code is already there) and ask to join. */
export async function askToJoin(page: Page, code: string, nickname: string): Promise<void> {
  await page.goto(`/rooms/${code}`);
  const form = page.locator('form[aria-labelledby=join-title]');
  await expect(form.getByLabel('Room code')).toHaveValue(code);
  await form.getByLabel('Your nickname').fill(nickname);
  const ask = form.getByRole('button', { name: 'Ask to join' });
  await expect(ask).toBeDisabled(); // 18+ not ticked yet
  await form.getByRole('checkbox', { name: 'I am 18 or over' }).check();
  await ask.click();
  await expect(page.getByText('Waiting for the host')).toBeVisible();
}

export async function admit(host: Page, page: Page, code: string, nickname: string, seat: number) {
  await askToJoin(page, code, nickname);
  await host.getByRole('button', { name: `Approve ${nickname}` }).click();
  await expect(page.getByTestId('room-code')).toBeVisible();
  await page.getByRole('button', { name: `Sit in seat ${seat}`, exact: true }).click();
  await expect(page.getByRole('button', { name: 'Sit out' })).toBeVisible();
}

/** Wait until one of the pages has its turn. */
export async function anyTurn(pages: Page[]): Promise<void> {
  await expect
    .poll(async () => {
      for (const p of pages) if (await p.getByTestId('action-bar').isVisible()) return true;
      return false;
    })
    .toBe(true);
}

/** Face-up hole cards on the page (cards on the board are not in a seat). */
export function faceUpHoleCards(page: Page) {
  return page
    .locator('[data-testid^="seat-"] [data-card]')
    .evaluateAll((els) => els.map((e) => e.getAttribute('data-card') ?? ''));
}

export async function roomHandCount(page: Page): Promise<number> {
  return page.evaluate(
    () =>
      new Promise<number>((resolve, reject) => {
        const open = indexedDB.open('pokermate');
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const all = open.result.transaction('hands', 'readonly').objectStore('hands').getAll();
          all.onsuccess = () => {
            open.result.close();
            resolve((all.result as { mode: string }[]).filter((h) => h.mode === 'room').length);
          };
          all.onerror = () => reject(all.error);
        };
      }),
  );
}

/**
 * Act for whoever's turn it is, mostly check or call, until `hands` hands have been stored by
 * every page. While a page has its turn, it must show exactly its own two cards face up.
 */
export async function playUntil(
  pages: Page[],
  hands: number,
  onTurn?: (p: Page) => Promise<boolean>,
) {
  let moves = 0;
  // WebKit in CI plays about one hand every 14 s here (Chromium every 2 s), so allow 25 s a hand.
  const limitMs = hands * 25_000;
  const deadline = Date.now() + limitMs;
  let nextCount = 0;
  for (;;) {
    // Reading every browser's database is slow, so count hands every 2 s, not on every pass.
    if (Date.now() >= nextCount) {
      const counts = await Promise.all(pages.map(roomHandCount));
      if (counts.every((c) => c >= hands)) return;
      if (Date.now() > deadline)
        throw new Error(`Only ${counts.join(', ')} hands after ${limitMs / 1000} s`);
      nextCount = Date.now() + 2000;
    }
    for (const page of pages) {
      const bar = page.getByTestId('action-bar');
      if (!(await bar.isVisible())) continue;
      expect(await faceUpHoleCards(page)).toHaveLength(2);
      if (onTurn && (await onTurn(page))) continue;
      const fold = moves++ % 7 === 6;
      const button = fold
        ? bar.getByRole('button', { name: /^Fold/ })
        : bar.getByRole('button', { name: /^(Check|Call)/ });
      // The bar can go between the check and the click (the hand moved on); try again next pass.
      await button.click({ timeout: 500 }).catch(() => undefined);
    }
    await pages[0]!.waitForTimeout(50);
  }
}

/** Everyone goes all-in (or calls all-in) until the table asks how many times to run it. */
export async function allInAll(pages: Page[]): Promise<void> {
  const deadline = Date.now() + 30_000;
  while (!(await pages[0]!.getByTestId('run-choice').isVisible())) {
    if (Date.now() > deadline) throw new Error('The run choice never came up');
    for (const page of pages) {
      const bar = page.getByTestId('action-bar');
      if (!(await bar.isVisible())) continue;
      const raise = bar.getByRole('button', { name: 'Raise', exact: true });
      if (await raise.isEnabled()) {
        await raise.click();
        await bar
          .getByRole('group')
          .getByRole('button', { name: /All-in$/ })
          .click();
        await bar.getByRole('button', { name: /^All-in [\d,]+$/ }).click();
      } else await bar.getByRole('button', { name: /^(Call|All-in)/ }).click();
      await expect(bar).toHaveCount(0);
    }
    await pages[0]!.waitForTimeout(50);
  }
}

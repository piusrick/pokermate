import type { Browser, Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { allowedWords, cutOff, rawKeyPattern, screenText } from './helpers';

/**
 * Private rooms against a real room server (started by playwright.config.ts, /ws passed on by
 * `vite preview`). Each player is a separate browser context, so each has its own key and storage.
 */

async function player(browser: Browser, lang?: string): Promise<Page> {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await context.addInitScript((language) => {
    localStorage.setItem('pokermate.e2e.adult', '1');
    if (language) localStorage.setItem('pokermate.lang', language);
  }, lang ?? null);
  return context.newPage();
}

/** Every server message a page receives, to check what was never sent to it. */
function framesOf(page: Page): string[] {
  const frames: string[] = [];
  page.on('websocket', (ws) => ws.on('framereceived', (f) => frames.push(String(f.payload))));
  return frames;
}

async function createRoom(host: Page, nickname: string): Promise<string> {
  await host.goto('/rooms');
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
async function askToJoin(page: Page, code: string, nickname: string): Promise<void> {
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

async function admit(host: Page, page: Page, code: string, nickname: string, seat: number) {
  await askToJoin(page, code, nickname);
  await host.getByRole('button', { name: `Approve ${nickname}` }).click();
  await expect(page.getByTestId('room-code')).toBeVisible();
  await page.getByRole('button', { name: `Sit in seat ${seat}`, exact: true }).click();
  await expect(page.getByRole('button', { name: 'Sit out' })).toBeVisible();
}

/** Wait until one of the pages has its turn. */
async function anyTurn(pages: Page[]): Promise<void> {
  await expect
    .poll(async () => {
      for (const p of pages) if (await p.getByTestId('action-bar').isVisible()) return true;
      return false;
    })
    .toBe(true);
}

/** Face-up hole cards on the page (cards on the board are not in a seat). */
function faceUpHoleCards(page: Page) {
  return page
    .locator('[data-testid^="seat-"] [data-card]')
    .evaluateAll((els) => els.map((e) => e.getAttribute('data-card') ?? ''));
}

async function roomHandCount(page: Page): Promise<number> {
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
async function playUntil(pages: Page[], hands: number, onTurn?: (p: Page) => Promise<boolean>) {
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

test('four browsers: share link, host approves, seats, 20 hands; chip count adds up; hands in History as Room, not in Stats', async ({
  browser,
}) => {
  test.setTimeout(720_000);
  const host = await player(browser);
  const code = await createRoom(host, 'Ricky');
  const guests = [await player(browser), await player(browser), await player(browser)];
  const names = ['Amy', 'Ben', 'Chen'];
  for (const [i, g] of guests.entries()) await admit(host, g, code, names[i]!, i + 2);
  const all = [host, ...guests];
  await host.getByRole('button', { name: 'Start game' }).click();
  for (const p of all) await expect(p.getByTestId('room-status')).toHaveText('Game on');

  await playUntil(all, 20);

  await host.getByRole('button', { name: 'End game' }).click();
  await host.getByRole('button', { name: 'Yes, end the game' }).click();
  let total = 0;
  for (const p of all) {
    const summary = p.getByTestId('room-summary');
    await expect(summary.locator('tbody tr')).toHaveCount(4);
    // The chip count is play money only: no currency, and no "who owes whom".
    expect(await summary.innerText()).not.toMatch(/\$|owe|pay|settle/i);
    if (p === host)
      for (const cell of await summary.getByTestId('ledger-net').allInnerTexts())
        total += Number(cell.replace(/,/g, ''));
  }
  // Chips only move between players, so the net results add up to zero.
  expect(total).toBe(0);

  await host.getByRole('link', { name: 'History' }).click();
  await expect(host.getByTestId('room-badge').first()).toBeVisible();
  await host.getByRole('link', { name: 'Stats' }).click();
  await expect(host.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(host.getByText('No hands to count yet.')).toBeVisible();
});

test('a player who drops and reloads mid-hand keeps the seat and the same cards', async ({
  browser,
}) => {
  test.setTimeout(180_000);
  const host = await player(browser);
  const code = await createRoom(host, 'Ricky');
  const guest = await player(browser);
  await admit(host, guest, code, 'Amy', 2);
  await host.getByRole('button', { name: 'Start game' }).click();

  let checked = false;
  await playUntil([host, guest], 2, async (page) => {
    if (checked || page !== guest) return false;
    const before = (await faceUpHoleCards(guest)).sort();
    await guest.reload();
    await expect(guest.getByTestId('room-code')).toBeVisible();
    await expect(guest.getByTestId('action-bar')).toBeVisible();
    expect((await faceUpHoleCards(guest)).sort()).toEqual(before);
    await expect(guest.getByRole('button', { name: 'Sit out' })).toBeVisible();
    checked = true;
    return false;
  });
  expect(checked).toBe(true);
});

test('a declined player never sees the table or any cards', async ({ browser }) => {
  const host = await player(browser);
  const code = await createRoom(host, 'Ricky');
  const friend = await player(browser);
  await admit(host, friend, code, 'Amy', 2);
  await host.getByRole('button', { name: 'Start game' }).click();
  await anyTurn([host, friend]);

  const stranger = await player(browser);
  const frames = framesOf(stranger);
  await askToJoin(stranger, code, 'Stranger');
  await host.getByRole('button', { name: 'Decline Stranger' }).click();
  await expect(stranger.getByText('The host declined your request.')).toBeVisible();
  await expect(stranger.getByTestId('room-code')).toHaveCount(0);
  expect(frames.length).toBeGreaterThan(0);
  for (const f of frames) {
    expect(f).not.toContain('"t":"view"');
    expect(f).not.toContain('holeCards');
    expect(f).not.toContain('"t":"room"');
  }
});

for (const [lang, label] of [
  ['zh-Hans', '简体中文'],
  ['zh-Hant', '繁體中文'],
] as const) {
  test(`rooms in ${label}: lobby, waiting and table have no raw keys, no English and nothing cut off`, async ({
    browser,
  }) => {
    const RAW = await rawKeyPattern();
    const ALLOWED = await allowedWords();
    // Key names on the action bar stay as printed on the keyboard.
    ALLOWED.add('Enter');
    const problems: string[] = [];
    const check = async (page: Page, where: string) => {
      await expect(page.locator('html')).toHaveAttribute('lang', lang);
      for (const width of [1280, 1024]) {
        await page.setViewportSize({ width, height: 900 });
        // Nicknames are players' own words (the dealer button's "D" can run into one).
        // Room codes are random letters and numbers, so they are left out too.
        const text = (await screenText(page)).replace(/Ricky|Amy|\b[A-Z2-9]{6}\b/g, ' ');
        const raw = text.match(RAW);
        if (raw) problems.push(`${where}: raw key "${raw[0]}"`);
        const english = (text.match(/[A-Za-z]{4,}/g) ?? []).filter((w) => !ALLOWED.has(w));
        if (english.length)
          problems.push(`${where}: English "${[...new Set(english)].join(', ')}"`);
        for (const c of await cutOff(page)) problems.push(`${where} ${width}px: cut off "${c}"`);
      }
    };

    const host = await player(browser, lang);
    await host.goto('/rooms');
    await expect(host.locator('form[aria-labelledby=create-title]')).toBeVisible();
    await check(host, 'lobby');
    const form = host.locator('form[aria-labelledby=create-title]');
    await form.locator('input').first().fill('Ricky');
    await form.locator('button[type=submit]').click();
    await expect(host.getByTestId('room-code')).toBeVisible();
    await host.getByTestId('pick-seat').getByRole('button').first().click();
    await expect(host.getByTestId('pick-seat')).toHaveCount(0);
    const code = host.url().slice(-6);

    const guest = await player(browser, lang);
    await guest.goto(`/rooms/${code}`);
    const join = guest.locator('form[aria-labelledby=join-title]');
    await join.locator('input').nth(1).fill('Amy');
    await join.getByRole('checkbox').check();
    await join.locator('button[type=submit]').click();
    await expect(guest.locator('[role=status]').first()).toBeVisible();
    await check(guest, 'waiting');
    await check(host, 'table with a request');

    await host.getByTestId('host-requests').getByRole('button').first().click();
    await expect(guest.getByTestId('room-code')).toBeVisible();
    await guest.getByTestId('pick-seat').getByRole('button').first().click();
    await host.getByTestId('host-start').click();
    await anyTurn([host, guest]);
    await check(host, 'table in play');
    await check(guest, 'guest table in play');
    expect(problems).toEqual([]);
  });
}

import type { Locator, Page } from '@playwright/test';
import { expect, test } from './fixtures';
import {
  cutOff,
  overlapping,
  ready,
  SCREENS,
  seriousIssues,
  settingSaved,
  waitForHero,
} from './helpers';
import { admit, createRoom, playUntil, player } from './roomHelpers';

/**
 * Phones (docs/SPEC.md F14, brought forward 22/12/2026): an Android-size and an iPhone-size
 * screen, upright and sideways, with touch. CI runs these in Chromium and WebKit.
 */
const UPRIGHT = { width: 390, height: 844 };
const SMALL = { width: 360, height: 780 };
const SIDEWAYS = { width: 844, height: 390 };
const touch = { isMobile: true, hasTouch: true };

async function startGame(page: Page, seats: 2 | 6 | 8 | 9 | 10 = 6): Promise<void> {
  await page.goto('/play');
  const speed = page.getByLabel(/Bot speed/);
  await speed.focus();
  await page.keyboard.press('Home'); // bots act at once
  if (seats !== 6)
    await page
      .getByRole('button', { name: seats === 2 ? 'Heads-up' : `${seats}-max`, exact: true })
      .tap();
  await page.getByRole('button', { name: 'Start game' }).tap();
  await page.waitForURL('**/play/table');
  await expect(page.getByTestId('table')).toHaveAttribute('data-compact', /portrait|landscape/);
}

async function inViewport(page: Page, locator: Locator): Promise<boolean> {
  const box = await locator.boundingBox();
  const vp = page.viewportSize()!;
  return (
    box !== null &&
    box.y >= 0 &&
    box.y + box.height <= vp.height + 1 &&
    box.x >= 0 &&
    box.x + box.width <= vp.width + 1
  );
}

/** Play until the board is out (flop or later) so the middle of the table is in use. */
async function reachFlop(page: Page): Promise<void> {
  for (let i = 0; i < 40; i++) {
    if ((await page.getByTestId('board').locator('[data-card]').count()) >= 3) return;
    if ((await waitForHero(page)) === 'done')
      await page.getByRole('button', { name: 'Next hand' }).tap();
    else
      await page
        .getByTestId('action-bar')
        .getByRole('button', { name: /^(Check|Call)/ })
        .tap();
  }
}

test.describe('upright phone', () => {
  test.use({ viewport: UPRIGHT, ...touch });

  test('every screen at 390 and 360 px wide: no sideways scrolling and nothing cut off, in all three languages', async ({
    page,
  }) => {
    test.setTimeout(300_000);
    await startGame(page);
    const problems: string[] = [];
    for (const [lang, label] of [
      ['en', 'English'],
      ['zh-Hans', '简体中文'],
      ['zh-Hant', '繁體中文'],
    ] as const) {
      await page.setViewportSize(UPRIGHT);
      await page.goto('/settings');
      await page.getByRole('button', { name: label }).tap();
      await settingSaved(page, (s) => s.language === lang);
      for (const size of [UPRIGHT, SMALL]) {
        await page.setViewportSize(size);
        for (const path of SCREENS) {
          await page.goto(path);
          await ready(page);
          const wide = await page.evaluate(() => document.documentElement.scrollWidth);
          if (wide > size.width) problems.push(`${lang} ${size.width}px ${path}: ${wide}px wide`);
          for (const c of await cutOff(page))
            problems.push(`${lang} ${size.width}px ${path}: cut off "${c}"`);
        }
      }
    }
    expect(problems).toEqual([]);
  });

  for (const seats of [2, 6, 8, 9, 10] as const)
    test(`bot table upright, ${seats} seats: no seat overlaps another seat, the dealer or the board`, async ({
      page,
    }) => {
      await page.setViewportSize(seats >= 8 ? SMALL : UPRIGHT);
      await startGame(page, seats);
      await reachFlop(page);
      expect(await overlapping(page)).toEqual([]);
    });

  test('the action buttons stay on screen while the page scrolls; every button is at least 44 px', async ({
    page,
  }) => {
    await startGame(page);
    await waitForHero(page);
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    const area = page.getByTestId('action-area');
    await expect(area).toBeVisible();
    expect(await inViewport(page, area)).toBe(true);
    await page.evaluate(() => window.scrollTo(0, 0));
    expect(await inViewport(page, area)).toBe(true);
    const small = await page
      .locator('main button:visible, nav a:visible')
      .evaluateAll((els) =>
        els
          .filter((e) => e.getBoundingClientRect().height < 44)
          .map((e) => `${e.textContent?.trim()} ${Math.round(e.getBoundingClientRect().height)}px`),
      );
    expect(small).toEqual([]);
    // Keyboard hints mean nothing on a touch screen.
    await expect(page.getByText(/^Keys:/)).toBeHidden();
  });

  test('ten hands played by tapping only', async ({ page }) => {
    await startGame(page);
    let finished = 0;
    let taps = 0;
    while (finished < 10) {
      if ((await waitForHero(page)) === 'turn') {
        const bar = page.getByTestId('action-bar');
        await bar
          .getByRole('button', { name: taps++ % 5 === 4 ? /^Fold/ : /^(Check|Call)/ })
          .tap({ timeout: 2000 })
          .catch(() => undefined);
        continue;
      }
      finished++;
      if (finished < 10) await page.getByRole('button', { name: 'Next hand' }).tap();
    }
    await expect(page.getByTestId('hand-result')).toBeVisible();
  });

  test('Coach, Session and Hand log tabs: each opens, and the coach gives advice on your turn', async ({
    page,
  }) => {
    await startGame(page);
    await waitForHero(page);
    const tabs = page.getByRole('tablist', { name: 'Table panels' });
    await expect(tabs.getByRole('tab', { name: 'Coach' })).toHaveAttribute('aria-selected', 'true');
    for (const [name, check] of [
      ['Session', () => page.getByText('This session')],
      ['Hand log', () => page.getByRole('region', { name: 'Hand log' })],
      ['Coach', () => page.getByTestId('coach-panel')],
    ] as const) {
      await tabs.getByRole('tab', { name }).tap();
      await expect(tabs.getByRole('tab', { name })).toHaveAttribute('aria-selected', 'true');
      await expect(check()).toBeVisible();
    }
    if ((await waitForHero(page)) === 'turn')
      await expect(page.getByTestId('coach-suggestion')).toBeVisible();
  });

  test('the bottom menu reaches every screen', async ({ page }) => {
    await page.goto('/');
    const nav = page.getByRole('navigation', { name: 'Main menu' });
    expect(await inViewport(page, nav)).toBe(true);
    for (const [name, url] of [
      ['Play', '/play'],
      ['Rooms', '/rooms'],
      ['Drills', '/drills'],
      ['Equity', '/equity'],
      ['History', '/history'],
      ['Stats', '/stats'],
      ['Settings', '/settings'],
      ['Home', '/'],
    ] as const) {
      await nav.getByRole('link', { name }).tap();
      await expect(page).toHaveURL(new RegExp(`${url}$`));
      await ready(page);
    }
  });

  test('axe: no serious issues on the phone table and Rooms', async ({ page }) => {
    await startGame(page);
    await waitForHero(page);
    await page.waitForTimeout(300);
    const found = (await seriousIssues(page)).map((i) => `table ${i}`);
    await page.goto('/rooms');
    await ready(page);
    found.push(...(await seriousIssues(page)).map((i) => `rooms ${i}`));
    expect(found).toEqual([]);
  });
});

test.describe('sideways phone', () => {
  test.use({ viewport: SIDEWAYS, ...touch });

  for (const seats of [6, 8] as const)
    test(`bot table sideways, ${seats} seats: the whole table and the action buttons fit without scrolling`, async ({
      page,
    }) => {
      await startGame(page, seats);
      await waitForHero(page);
      expect(await overlapping(page)).toEqual([]);
      await page.evaluate(() => window.scrollTo(0, 0));
      expect(await inViewport(page, page.getByTestId('table'))).toBe(true);
      for (const seat of await page.locator('[data-testid^="seat-"]').all())
        expect(await inViewport(page, seat), (await seat.getAttribute('data-testid')) ?? '').toBe(
          true,
        );
      expect(await inViewport(page, page.getByTestId('action-area'))).toBe(true);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
        SIDEWAYS.width,
      );
    });
});

test('private room on two phones: join, play 5 hands, chip count on its tab', async ({
  browser,
}) => {
  test.setTimeout(300_000);
  const host = await player(browser, undefined, { viewport: UPRIGHT, ...touch });
  const code = await createRoom(host, 'Ricky');
  const guest = await player(browser, undefined, { viewport: SIDEWAYS, ...touch });
  await admit(host, guest, code, 'Amy', 2);
  await host.getByTestId('host-start').tap();
  await playUntil([host, guest], 5);
  for (const p of [host, guest]) {
    await p.getByRole('tab', { name: 'Chip count' }).tap();
    await expect(p.getByTestId('room-ledger').locator('tbody tr')).toHaveCount(2);
    expect(await p.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      p.viewportSize()!.width,
    );
  }
});

test('room chat on a phone: a tab with an unread count, clear of the action buttons', async ({
  browser,
}) => {
  test.setTimeout(120_000);
  const host = await player(browser, undefined, { viewport: UPRIGHT, ...touch });
  const code = await createRoom(host, 'Ricky');
  const guest = await player(browser, undefined, { viewport: SIDEWAYS, ...touch });
  await admit(host, guest, code, 'Amy', 2);
  await host.getByTestId('host-start').tap();
  await guest.getByRole('tab', { name: 'Chat' }).tap();
  for (const text of ['Hi Ricky', '晚上好，祝你好運']) {
    await guest.getByRole('textbox', { name: 'Message' }).fill(text);
    await guest.getByRole('button', { name: 'Send' }).tap();
    await expect(guest.getByRole('log', { name: 'Chat' })).toContainText(text);
  }
  await expect(host.getByTestId('badge-chat')).toContainText('2 new messages');
  await host.getByRole('tab', { name: 'Chat' }).tap();
  await expect(host.getByTestId('badge-chat')).toHaveCount(0);
  await expect(host.getByRole('log', { name: 'Chat' })).toContainText('晚上好，祝你好運');
  for (const p of [host, guest]) {
    const send = p.getByRole('button', { name: 'Send' });
    await p.getByRole('textbox', { name: 'Message' }).fill('ok');
    await send.click({ trial: true }); // nothing covers it
    expect(await seriousIssues(p)).toEqual([]);
    expect(await p.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      p.viewportSize()!.width,
    );
  }
});

test.describe('cards by tapping', () => {
  test.use({ viewport: UPRIGHT, ...touch });

  test('Spot analyser: pick your cards by tapping, every card button at least 44 px', async ({
    page,
  }) => {
    await page.goto('/drills/spot');
    await ready(page);
    const hero = page.getByRole('textbox', { name: 'Your cards', exact: true });
    await page.getByRole('button', { name: 'Pick Your cards' }).tap();
    await hero.fill('');
    const picker = page.getByRole('group', { name: 'Pick Your cards' });
    await picker.getByRole('radio', { name: 'Clubs' }).tap();
    await picker.getByRole('button', { name: 'J♣', exact: true }).tap();
    await picker.getByRole('button', { name: '10♣', exact: true }).tap();
    await expect(hero).toHaveValue('Jc Tc');
    const small = await picker
      .getByRole('button')
      .evaluateAll((els) => els.filter((e) => e.getBoundingClientRect().height < 44).length);
    expect(small).toBe(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      UPRIGHT.width,
    );
  });
});

test.describe('narrow sideways phone', () => {
  // Smaller phones held sideways are narrower than the width where computers get the side menu.
  test.use({ viewport: { width: 750, height: 342 }, ...touch });

  test('the screen sits beside the menu, not under it', async ({ page }) => {
    await page.goto('/play');
    await ready(page);
    const main = (await page.locator('main').boundingBox())!;
    expect(main.y).toBe(0);
    expect(main.x).toBeGreaterThan(0);
  });
});

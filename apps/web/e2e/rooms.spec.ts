import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { allowedWords, cutOff, rawKeyPattern, screenText } from './helpers';
import {
  admit,
  allInAll,
  anyTurn,
  askToJoin,
  createRoom,
  faceUpHoleCards,
  framesOf,
  playUntil,
  roomHandCount,
  player,
} from './roomHelpers';

/**
 * Private rooms against a real room server (started by playwright.config.ts, /ws passed on by
 * `vite preview`). Each player is a separate browser context, so each has its own key and storage.
 */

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

test('no calculator or Spot analyser while in a room, in any tab; both open again after leaving', async ({
  browser,
}) => {
  const host = await player(browser);
  await createRoom(host, 'Ricky');
  await host.getByRole('link', { name: 'Equity calculator' }).click();
  await expect(host.getByTestId('room-blocked')).toBeVisible();
  const tab = await host.context().newPage();
  await tab.goto('/drills/spot');
  await expect(tab.getByTestId('room-blocked')).toBeVisible();
  await expect(tab.getByRole('button', { name: 'Open the equity calculator' })).toHaveCount(0);
  await host.getByRole('link', { name: 'Back to the room' }).click();
  await host.getByRole('button', { name: 'Leave room' }).click();
  await expect(tab.getByRole('heading', { level: 1, name: 'Spot analyser' })).toBeVisible();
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

test('chat: both players read it, it survives a reload, and typing never plays the hand', async ({
  browser,
}) => {
  test.setTimeout(120_000);
  const host = await player(browser);
  const code = await createRoom(host, 'Ricky');
  const guest = await player(browser);
  await admit(host, guest, code, 'Amy', 2);
  const say = async (p: Page, text: string) => {
    const box = p.getByRole('textbox', { name: 'Message' });
    await box.fill(text);
    await box.press('Enter');
    await expect(box).toHaveValue('');
  };
  const log = (p: Page) => p.getByRole('log', { name: 'Chat' });
  await say(host, 'Welcome Amy');
  await expect(log(guest)).toContainText('RickyWelcome Amy');
  // On a laptop screen the host can type without scrolling past the host controls.
  await host.setViewportSize({ width: 1366, height: 768 });
  await expect(host.getByRole('button', { name: 'Send' })).toBeInViewport({ ratio: 1 });
  await host.getByRole('button', { name: 'Start game' }).click();
  await anyTurn([host, guest]);
  const actor = (await host.getByTestId('action-bar').isVisible()) ? host : guest;
  const other = actor === host ? guest : host;
  await actor.getByRole('textbox', { name: 'Message' }).pressSequentially('off for coffee');
  await actor.keyboard.press('Enter');
  await expect(log(other)).toContainText('off for coffee');
  await expect(other.locator('[data-testid^="remark-"]')).toHaveText('off for coffee');
  await expect(actor.getByTestId('action-bar')).toBeVisible(); // still their turn
  await guest.reload();
  await expect(log(guest)).toContainText('Welcome Amy');
  await expect(log(guest)).toContainText('off for coffee');
});

test('all-in before the flop: both players agree to run it three times and see three boards; it replays from History', async ({
  browser,
}) => {
  test.setTimeout(120_000);
  const host = await player(browser);
  const code = await createRoom(host, 'Ricky');
  const guest = await player(browser);
  await admit(host, guest, code, 'Amy', 2);
  await host.getByRole('button', { name: 'Start game' }).click();
  await anyTurn([host, guest]);
  await allInAll([host, guest]);

  // Sitting out stops the next deal, so the boards stay on screen to be checked.
  await guest.getByRole('button', { name: 'Sit out' }).click();
  await host.getByRole('button', { name: 'Three times' }).click();
  await expect(guest.getByTestId('run-picks')).toContainText('Ricky: Three times');
  await guest.getByRole('button', { name: 'Twice' }).click();
  await expect(host.getByTestId('run-picks')).toContainText('Amy: Twice');
  // They differ, so nothing is dealt yet; the guest comes round to three.
  await expect(host.getByTestId('boards')).toHaveCount(0);
  await guest.getByRole('button', { name: 'Three times' }).click();
  for (const p of [host, guest]) {
    await expect(p.getByTestId('boards').locator('li')).toHaveCount(3);
    await expect(p.getByTestId('board-3').locator('[data-card]')).toHaveCount(5);
    await expect(p.getByTestId('run-choice')).toHaveCount(0);
  }
  await expect.poll(() => roomHandCount(host)).toBe(1);
  await host.getByRole('link', { name: 'History' }).click();
  await host
    .getByRole('link', { name: /Replay/ })
    .first()
    .click();
  await host.getByRole('button', { name: 'Go to end' }).click();
  await expect(host.getByTestId('boards').locator('li')).toHaveCount(3);
});

test('a time chip adds 30 seconds; a player out of chips rebuys two starting stacks, level with the chip leader', async ({
  browser,
}) => {
  test.setTimeout(240_000);
  const host = await player(browser);
  const code = await createRoom(host, 'Ricky');
  const guest = await player(browser);
  await admit(host, guest, code, 'Amy', 2);
  const all = [host, guest];
  await host.getByRole('button', { name: 'Start game' }).click();

  await anyTurn(all);
  const first = (await host.getByTestId('action-bar').isVisible()) ? host : guest;
  await first.getByRole('button', { name: 'Time chip: +30 s (4 left)' }).click();
  for (const p of all) {
    await expect(p.getByTestId('room-timer')).toHaveText(/: [345]\d s \(time chip used\)/);
    await expect(p.getByTestId('room-players')).toContainText('Time chips: 3');
  }

  // All-in until one of them is out of chips (a split pot plays another hand).
  let bust: Page | null = null;
  while (!bust) {
    await allInAll(all);
    for (const p of all)
      await p.getByTestId('run-choice').getByRole('button', { name: 'Once' }).click();
    await expect(host.getByTestId('run-choice')).toHaveCount(0);
    await expect
      .poll(async () => {
        for (const p of all) if (await p.getByTestId('rebuy').isVisible()) return true;
        for (const p of all) if (await p.getByTestId('action-bar').isVisible()) return true;
        return false;
      })
      .toBe(true);
    for (const p of all) if (await p.getByTestId('rebuy').isVisible()) bust = p;
  }
  const box = bust.getByTestId('rebuy');
  await box.getByRole('button', { name: 'One more' }).click();
  await expect(box.getByRole('button', { name: 'One more' })).toBeDisabled();
  await box.getByRole('button', { name: 'Rebuy 60,000' }).click();
  // The host's own rebuy needs no approval.
  if (bust === guest)
    await host.getByRole('button', { name: 'Approve rebuy for Amy: 60,000' }).click();
  await anyTurn(all);
  for (const p of all) {
    const ledger = p.getByTestId('room-ledger');
    const texts = await ledger.getByTestId('ledger-rebuys').allInnerTexts();
    expect(texts.map((x) => x.trim()).sort()).toEqual(['0', '2']);
  }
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
    await check(host, 'lobby');
    await host.getByTestId('room-choice').getByRole('button').first().click();
    await expect(host.locator('form[aria-labelledby=create-title]')).toBeVisible();
    await check(host, 'create form');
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

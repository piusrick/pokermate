import { readFile, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, test } from './fixtures';
import {
  allowedWords,
  cutOff,
  heroCards,
  playHands,
  rawKeyPattern,
  ready,
  seriousIssues,
  screenText,
  SCREENS,
  settingSaved,
  startFastGame,
  storedHands,
  waitForHero,
} from './helpers';

const DIST = join(import.meta.dirname, '..', 'dist');

test.describe('first run', () => {
  test.use({ firstRun: true });
  test('first run: language and 18+ on one page, then nickname, then Home; remembered after reload', async ({
    page,
    pageErrors,
  }) => {
    await page.goto('/stats');
    await expect(page.getByText('Step 1 of 2')).toBeVisible();
    await expect(page.getByRole('navigation')).toHaveCount(0);
    await page.getByRole('button', { name: '简体中文' }).click();
    await expect(page.getByRole('button', { name: '下一步' })).toBeDisabled();
    await page.getByLabel('我已年满 18 岁').check();
    await page.getByRole('button', { name: '下一步' }).click();
    await page.getByLabel('私人房间昵称').fill('  Ricky ');
    await page.getByRole('button', { name: '保存并开始' }).click();
    await expect(page.getByRole('navigation', { name: '主菜单' })).toBeVisible();
    await settingSaved(page, (s) => {
      const p = s.preferences as { ageConfirmedAt?: string; nickname?: string } | undefined;
      return s.language === 'zh-Hans' && Boolean(p?.ageConfirmedAt) && p?.nickname === 'Ricky';
    });
    await page.reload();
    await expect(page.getByRole('navigation', { name: '主菜单' })).toBeVisible();
    await page.goto('/settings');
    await expect(page.getByLabel('私人房间昵称')).toHaveValue('Ricky');
    expect(pageErrors).toEqual([]);
  });
});

test('service worker caches the app; with the network cut, every single-player screen still loads', async ({
  page,
  context,
  pageErrors,
}) => {
  await page.goto('/');
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  // The first visit installs the worker; the next load is controlled by it.
  await page.reload();
  await expect
    .poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller)))
    .toBe(true);
  await context.setOffline(true);
  for (const path of SCREENS.filter((p) => p !== '/play/table')) {
    await page.goto(path);
    await ready(page);
  }
  // A game works offline too.
  await startFastGame(page);
  await waitForHero(page);
  await context.setOffline(false);
  expect(pageErrors.filter((e) => !/ERR_INTERNET_DISCONNECTED/.test(e))).toEqual([]);
});

test('update available note appears after a new build and reloads into it', async ({ page }) => {
  await page.goto('/');
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await page.reload();
  await expect
    .poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller)))
    .toBe(true);
  // A "new deploy": change the service worker file, then let the page check for it.
  const sw = join(DIST, 'sw.js');
  const original = await readFile(sw, 'utf8');
  try {
    await writeFile(sw, `${original}\n// new build ${Date.now()}\n`);
    await page.evaluate(async () => (await navigator.serviceWorker.getRegistration())?.update());
    const note = page.getByTestId('update-note');
    await expect(note).toBeVisible({ timeout: 20_000 });
    await expect(note).toContainText('A new version of PokerMate is ready.');
    const before = await page.evaluate(() => navigator.serviceWorker.controller?.scriptURL);
    await note.getByRole('button', { name: 'Reload' }).click();
    await page.waitForLoadState('load');
    await ready(page);
    await expect(page.getByTestId('update-note')).toHaveCount(0);
    expect(before).toBeTruthy();
  } finally {
    await writeFile(sw, original);
  }
});

test('main bundle under 300 KB before gzip; drills, stats and the editor load on demand', async ({
  page,
}) => {
  const html = await readFile(join(DIST, 'index.html'), 'utf8');
  const entry = html.match(/<script type="module" crossorigin src="\/assets\/([^"]+)"/)![1]!;
  const size = (await stat(join(DIST, 'assets', entry))).size;
  console.log(`main app file ${entry}: ${size} bytes`);
  expect(size).toBeLessThan(300_000);
  // None of the on-demand screens are preloaded by the first page.
  for (const screen of [
    'Stats',
    'RangeEditor',
    'PreflopDrill',
    'OddsDrill',
    'EquityCalculator',
    'TableScreen',
  ])
    expect(html).not.toContain(`/${screen}-`);
  // Opening Home downloads none of them either.
  const loaded: string[] = [];
  page.on('request', (r) => loaded.push(r.url()));
  await page.goto('/');
  await ready(page);
  expect(loaded.filter((u) => /\/(Stats|RangeEditor|PreflopDrill|OddsDrill)-/.test(u))).toEqual([]);
  await page.getByRole('link', { name: 'Stats' }).click();
  await expect(page).toHaveURL(/\/stats$/);
  await expect.poll(() => loaded.some((u) => /\/Stats-[^/]+\.js$/.test(u))).toBe(true);
});

test('Content Security Policy has no unsafe-eval and no inline scripts; the app runs under it', async ({
  page,
  pageErrors,
}) => {
  const html = await readFile(join(DIST, 'index.html'), 'utf8');
  const csp = html
    .match(/http-equiv="Content-Security-Policy" content="([^"]+)"/)![1]!
    .replace(/&#39;/g, "'");
  expect(csp).toContain("script-src 'self'");
  expect(csp).not.toMatch(/unsafe-eval|unsafe-inline/);
  expect(html).not.toMatch(/<script(?![^>]*\bsrc=)[^>]*>/);
  const violations: string[] = [];
  page.on('console', (m) => {
    if (/Content Security Policy/i.test(m.text())) violations.push(m.text());
  });
  await playHands(page, 2);
  for (const path of SCREENS) {
    await page.goto(path);
    await ready(page);
  }
  await page.goto('/equity');
  await page.getByRole('textbox', { name: 'Player 1' }).fill('AsKs');
  await page.getByRole('textbox', { name: 'Player 2' }).fill('QQ,JJ');
  await page.getByRole('button', { name: 'Calculate' }).click();
  await expect(page.getByTestId('eq-method')).toContainText(/trials|deals/, { timeout: 30_000 });
  expect(violations).toEqual([]);
  expect(pageErrors).toEqual([]);
});

test('keyboard only: every screen can be reached and used, with visible focus', async ({
  page,
}) => {
  await page.goto('/');
  await ready(page);
  for (const name of ['Play', 'Drills', 'History', 'Stats', 'Settings']) {
    // Tab until the menu link has focus, then press Enter.
    const link = page.getByRole('navigation').getByRole('link', { name });
    for (let i = 0; i < 40 && !(await link.evaluate((el) => el === document.activeElement)); i++)
      await page.keyboard.press('Tab');
    await expect(link).toBeFocused();
    const outline = await link.evaluate((el) => getComputedStyle(el).outlineStyle);
    expect(outline).not.toBe('none');
    await page.keyboard.press('Enter');
    await ready(page);
  }
  // Settings by keyboard: switch to the dark theme.
  const dark = page.getByRole('button', { name: 'Dark', exact: true });
  await dark.focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('html')).toHaveClass(/dark/);
  // The range grid moves with the arrow keys.
  await page.goto('/drills/ranges');
  const aa = page.getByTestId('range-grid').getByRole('button', { name: /^AA:/ });
  await aa.focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByTestId('range-grid').getByRole('button', { name: /^AKs:/ })).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(page.getByTestId('range-grid').getByRole('button', { name: /^KK:/ })).toBeFocused();
});

test('every screen in Simplified and Traditional Chinese: no raw keys or leftover English; nothing cut off at 1280 and 1024 px', async ({
  page,
}) => {
  test.setTimeout(300_000);
  await playHands(page, 2);
  const RAW = await rawKeyPattern();
  const ALLOWED = await allowedWords();
  const problems: string[] = [];
  for (const [lang, label] of [
    ['en', 'English'],
    ['zh-Hans', '简体中文'],
    ['zh-Hant', '繁體中文'],
  ] as const) {
    await page.goto('/settings');
    await page.getByRole('button', { name: label }).click();
    await expect(page.locator('html')).toHaveAttribute('lang', lang);
    await settingSaved(page, (s) => s.language === lang);
    for (const width of [1280, 1024]) {
      await page.setViewportSize({ width, height: 900 });
      for (const path of SCREENS) {
        await page.goto(path);
        await ready(page);
        const text = await screenText(page);
        const raw = text.match(RAW);
        if (raw) problems.push(`${lang} ${path}: raw key "${raw[0]}"`);
        if (lang !== 'en') {
          const english = (text.match(/[A-Za-z]{4,}/g) ?? []).filter((w) => !ALLOWED.has(w));
          if (english.length)
            problems.push(
              `${lang} ${path}: English "${[...new Set(english)].slice(0, 5).join(', ')}"`,
            );
        }
        for (const c of await cutOff(page))
          problems.push(`${lang} ${width}px ${path}: cut off "${c}"`);
      }
    }
  }
  expect(problems).toEqual([]);
});

test('no screen shows a money value, a payment link or a real-money site link', async ({
  page,
}) => {
  await playHands(page, 2);
  const problems: string[] = [];
  for (const path of SCREENS) {
    await page.goto(path);
    await ready(page);
    const text = await screenText(page);
    const money = text.match(
      /(\$|A\$|AUD|USD|€|£|¥)\s?\d|\b(deposit|withdraw|cash ?out|buy chips|purchase|pay now)\b/i,
    );
    if (money) problems.push(`${path}: "${money[0]}"`);
    const links = await page
      .locator('a[href^="http"]')
      .evaluateAll((as) => as.map((a) => (a as HTMLAnchorElement).href));
    for (const href of links) {
      const host = new URL(href).hostname;
      if (!['www.gamblinghelponline.org.au', 'github.com'].includes(host))
        problems.push(`${path}: link ${href}`);
    }
  }
  expect(problems).toEqual([]);
});

test('200 bot hands at the fastest speed with no rule errors', async ({ page, pageErrors }) => {
  test.setTimeout(600_000);
  await playHands(page, 200);
  const hands = await storedHands(page);
  expect(hands).toHaveLength(200);
  const total = hands.reduce((s, h) => s + h.netHero, 0);
  expect(Number.isFinite(total)).toBe(true);
  await expect(page.getByRole('alert')).toHaveCount(0);
  expect(pageErrors).toEqual([]);
});

test('replace the starter pack by import, and the coach uses the new charts', async ({
  page,
  pageErrors,
}) => {
  // A pack where the cutoff folds ace-queen offsuit (the starter raises it).
  const starter = JSON.parse(
    await readFile(
      join(import.meta.dirname, '../../../data/ranges/starter-6max-100bb.json'),
      'utf8',
    ),
  ) as {
    id: string;
    name: string;
    source: string;
    charts: { id: string; cells: { hand: string; freqs: object }[] }[];
  };
  const mine = { ...starter, id: 'my-pack', name: 'My pack', source: 'imported' };
  const co = mine.charts.find((c) => c.id === 'rfi-CO')!;
  co.cells = co.cells.map((c) => (c.hand === 'AQo' ? { hand: 'AQo', freqs: { fold: 1 } } : c));
  const file = test.info().outputPath('my-pack.json');
  await writeFile(file, JSON.stringify(mine));

  const coachSays = async () => {
    await page.goto('/drills/spot');
    await page.getByRole('button', { name: 'CO', exact: true }).click();
    await page.getByRole('button', { name: 'Pick Your cards' }).click();
    await page.getByRole('textbox', { name: 'Your cards' }).fill('Ah Qd');
    const next = page.getByTestId('spot-next');
    await next.getByRole('button', { name: 'Fold' }).click();
    await next.getByRole('button', { name: 'Fold' }).click();
    return page.getByTestId('spot-coach').getByTestId('coach-suggestion').innerText();
  };
  expect(await coachSays()).toMatch(/Raise/);
  await page.goto('/drills/ranges');
  await page.getByTestId('import-json').setInputFiles(file);
  await expect(page.getByText(/^Imported "/)).toBeVisible();
  await page.getByRole('button', { name: 'Use for the coach' }).click();
  await settingSaved(page, (s) => s.coachPackId === 'my-pack');
  expect(await coachSays()).toMatch(/Fold/);
  expect(pageErrors).toEqual([]);
});

test('export a backup, reset all data, import the backup, and see identical history and stats', async ({
  page,
  pageErrors,
}) => {
  await playHands(page, 5);
  await page.goto('/stats');
  await ready(page);
  const statsBefore = await page.getByTestId('stats-net').innerText();
  const handsBefore = await storedHands(page);
  await page.goto('/settings');
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Back up to a file' }).click();
  const file = (await (await download).path())!;
  await page.getByLabel('Type RESET to confirm').fill('RESET');
  await page.getByRole('button', { name: 'Reset all data' }).click();
  // Reset starts again from the first-run screens.
  await page.getByLabel('I am 18 or over').check();
  await page.getByRole('button', { name: 'Next' }).click();
  await page.getByRole('button', { name: 'Skip for now' }).click();
  expect(await storedHands(page)).toHaveLength(0);
  await page.goto('/settings');
  await page.locator('input[type=file]').setInputFiles(file);
  await expect(page.getByText('Backup restored.')).toBeVisible();
  expect(await storedHands(page)).toEqual(handsBefore);
  await page.goto('/stats');
  await page.getByRole('button', { name: 'All time' }).click();
  await expect(page.getByTestId('stats-net')).toHaveText(statsBefore);
  expect(pageErrors).toEqual([]);
});

test('flag a hand, open it in the replayer, step to the river, add a note, reload, and see the note persist', async ({
  page,
  pageErrors,
}) => {
  await startFastGame(page);
  // Flag the first hand, then play it out.
  await page.getByRole('button', { name: 'Flag for review' }).click();
  await expect(page.getByRole('button', { name: /Flagged/ })).toBeVisible();
  while ((await waitForHero(page)) === 'turn') {
    await page.keyboard.press('c');
    await page.waitForTimeout(20);
  }
  await page.goto('/history');
  await page.getByLabel('Flagged only').check();
  await expect(page.getByTestId('history-row')).toHaveCount(1);
  await page.getByTestId('history-row').first().getByRole('link', { name: 'Replay' }).click();
  const board = page.getByTestId('board').locator('[data-card]');
  const river = page.getByRole('button', { name: 'River' });
  if (await river.isEnabled()) {
    await river.click();
    await expect(board).toHaveCount(5);
  }
  await page.getByLabel('Notes').fill('Should have raised the turn');
  await page.getByRole('button', { name: 'Save notes' }).click();
  await expect(page.getByText('Saved')).toBeVisible();
  await page.reload();
  await expect(page.getByLabel('Notes')).toHaveValue('Should have raised the turn');
  expect(pageErrors).toEqual([]);
});

test('calculator at the table: a small window that follows the hand and blocks no action button', async ({
  page,
}) => {
  await startFastGame(page);
  while ((await waitForHero(page)) === 'done')
    await page.getByRole('button', { name: 'Next hand' }).click();
  await page.getByRole('button', { name: 'Open the equity calculator' }).click();
  const calc = page.getByTestId('table-calculator');
  await expect(calc.getByTestId('table-equity')).toHaveText(/\d+\.\d%$/, { timeout: 30_000 });
  // It shows the player's own cards.
  const cards = await heroCards(page);
  for (const c of cards) await expect(calc.locator(`[data-card="${c}"]`)).toHaveCount(1);
  // The action buttons are clear of it, and still work with it open.
  const a = (await calc.boundingBox())!;
  const b = (await page.getByTestId('action-bar').boundingBox())!;
  expect(
    a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y,
  ).toBe(true);
  // Keys typed in its boxes never reach the hand.
  await calc.getByRole('button', { name: 'By hand' }).click();
  await calc.getByRole('textbox', { name: 'Player 2' }).fill('QQ');
  await page.keyboard.press('f');
  await expect(page.getByTestId('action-bar')).toBeVisible();
  await calc.getByRole('button', { name: 'Follow' }).click();
  await page.getByTestId('action-bar').getByRole('button', { name: 'Fold' }).click();
  await expect(calc).toContainText('You are not in a hand right now');
  await calc.getByRole('button', { name: 'Close' }).click();
  await expect(calc).toHaveCount(0);
});

test('Preflop table at the table: opens on the hand in progress and keeps keys from it', async ({
  page,
}) => {
  await startFastGame(page);
  while ((await waitForHero(page)) === 'done')
    await page.getByRole('button', { name: 'Next hand' }).click();
  await page.getByRole('button', { name: 'Open the preflop table' }).click();
  const popup = page.getByRole('dialog', { name: 'Preflop table' });
  const ranks = (await heroCards(page)).map((c) => c[0]!);
  const answer = popup.getByTestId('lookup-answer');
  for (const r of ranks) await expect(popup.locator('[data-highlight] button')).toContainText(r);
  expect(await seriousIssues(page)).toEqual([]);
  // F would fold the hand behind it.
  await page.keyboard.press('f');
  await popup.getByRole('button', { name: /^AA:/ }).click();
  await expect(answer).toContainText('AA:');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Enter');
  await expect(answer).toContainText('AKs:');
  await page.keyboard.press('Escape');
  await expect(popup).toHaveCount(0);
  await expect(page.getByTestId('action-bar')).toBeVisible();
});

test('Analyse this hand: a played hand opens in the Spot analyser with the coach ready', async ({
  page,
}) => {
  await playHands(page, 1);
  await page.goto('/history');
  await page.getByRole('link', { name: 'Analyse this hand' }).click();
  await expect(page).toHaveURL(/\/drills\/spot\?hand=/);
  await expect(page.getByTestId('slots-hero').locator('[data-card]')).toHaveCount(2);
  await page.getByRole('link', { name: 'Start an empty spot instead' }).click();
  await expect(page.getByTestId('slots-hero').locator('[data-card]')).toHaveCount(0);
});

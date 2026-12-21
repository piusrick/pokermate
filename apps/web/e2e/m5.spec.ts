import { readFile, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';
import {
  playHands,
  SCREENS,
  settingSaved,
  startFastGame,
  storedHands,
  waitForHero,
} from './helpers';

const DIST = join(import.meta.dirname, '..', 'dist');

async function ready(page: Page) {
  await expect(
    page.locator('main h1, main h2').first(),
    `a heading on ${new URL(page.url()).pathname}`,
  ).toBeVisible({ timeout: 15_000 });
}

test.describe('first run', () => {
  test.use({ firstRun: true });
  test('first run: language, welcome with 18+, nickname, then Home; remembered after reload', async ({
    page,
    pageErrors,
  }) => {
    await page.goto('/stats');
    await expect(page.getByText('Step 1 of 3')).toBeVisible();
    await expect(page.getByRole('navigation')).toHaveCount(0);
    await page.getByRole('button', { name: '简体中文' }).click();
    await page.getByRole('button', { name: '下一步' }).click();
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
  await page.goto('/drills/equity');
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

const ROOT = join(import.meta.dirname, '..', '..', '..');
const readJson = async <T>(path: string) =>
  JSON.parse(await readFile(join(ROOT, path), 'utf8')) as T;

/** Text that looks like an untranslated key ("stats.title") or a leftover {{placeholder}}. */
async function rawKeyPattern(): Promise<RegExp> {
  const en = await readJson<Record<string, unknown>>('locales/en/common.json');
  return new RegExp(`\\{\\{|\\}\\}|\\b(${Object.keys(en).join('|')})\\.[a-zA-Z]+`);
}

/**
 * English words allowed on Chinese screens: data rather than interface text (bot names, the
 * starter pack's chart names, package names in the licences), poker shorthand players use as is,
 * and a few fixed words (the language's own name, file formats, the word typed to reset).
 */
async function allowedWords(): Promise<Set<string>> {
  const words = new Set(
    'PokerMate English JSON PokerStars RESET VPIP Gambling Help Online gamblinghelponline AsKs'.split(
      ' ',
    ),
  );
  const add = (text: string) => (text.match(/[A-Za-z]{4,}/g) ?? []).forEach((w) => words.add(w));
  (await readJson<{ names: string[] }>('data/table/bot-names.json')).names.forEach(add);
  const pack = await readJson<{ name: string; charts: { name: string }[] }>(
    'data/ranges/starter-6max-100bb.json',
  );
  add(pack.name);
  pack.charts.forEach((c) => add(c.name));
  const licences = await readJson<{ packages: { name: string; licence: string }[] }>(
    'data/about/licences.json',
  );
  licences.packages.forEach((p) => add(`${p.name} ${p.licence}`));
  // The leak finder names its file, data/stats/targets.json.
  add('data stats targets json');
  return words;
}

async function screenText(page: Page) {
  return page.locator('body').innerText();
}

async function cutOff(page: Page) {
  return page.evaluate(() => {
    const bad: string[] = [];
    for (const el of document.querySelectorAll<HTMLElement>('main *, nav *')) {
      if (!el.childNodes.length || el.closest('[aria-hidden="true"]')) continue;
      const own = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent!.trim());
      if (!own) continue;
      const s = getComputedStyle(el);
      const clips = s.overflowX === 'hidden' || s.overflowX === 'clip';
      // Screen-reader-only text is clipped on purpose.
      if (el.clientWidth <= 1 || el.closest('.sr-only')) continue;
      if (clips && el.scrollWidth > el.clientWidth + 1 && !el.title)
        bad.push(
          `${el.tagName.toLowerCase()}.${el.className} ${el.textContent!.trim().slice(0, 40)}`,
        );
    }
    if (document.documentElement.scrollWidth > window.innerWidth + 1)
      bad.push('(page scrolls sideways)');
    return bad;
  });
}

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
  await page.getByRole('button', { name: 'Next' }).click();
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

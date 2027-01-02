import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import AxeBuilder from '@axe-core/playwright';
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
  '/drills/preflop-table',
  '/drills/postflop',
  '/drills/odds',
  '/drills/ranges',
  '/equity',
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

/** Wait for the screen's heading (lazy screens load on demand). */
export async function ready(page: Page) {
  await expect(
    page.locator('main h1, main h2').first(),
    `a heading on ${new URL(page.url()).pathname}`,
  ).toBeVisible({ timeout: 15_000 });
}

const ROOT = join(import.meta.dirname, '..', '..', '..');
const readJson = async <T>(path: string) =>
  JSON.parse(await readFile(join(ROOT, path), 'utf8')) as T;

/** Text that looks like an untranslated key ("stats.title") or a leftover {{placeholder}}. */
export async function rawKeyPattern(): Promise<RegExp> {
  const en = await readJson<Record<string, unknown>>('locales/en/common.json');
  return new RegExp(`\\{\\{|\\}\\}|\\b(${Object.keys(en).join('|')})\\.[a-zA-Z]+`);
}

/**
 * English words allowed on Chinese screens: data rather than interface text (bot names, the
 * starter pack's chart names, package names in the licences), poker shorthand players use as is,
 * and a few fixed words (the language's own name, file formats, the word typed to reset).
 */
export async function allowedWords(): Promise<Set<string>> {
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

export async function screenText(page: Page) {
  return page.locator('body').innerText();
}

export async function cutOff(page: Page) {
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

/** Serious or critical accessibility issues axe finds on the page (WCAG 2.2 AA). */
export async function seriousIssues(page: Page) {
  const result = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  return result.violations
    .filter((v) => v.impact === 'serious' || v.impact === 'critical')
    .map(
      (v) =>
        `${v.id}: ${v.nodes
          .map((n) => n.target.join(' '))
          .slice(0, 3)
          .join(' | ')}`,
    );
}

type Box = { x: number; y: number; width: number; height: number };
const overlaps = (a: Box, b: Box) =>
  a.x < b.x + b.width - 1 &&
  b.x < a.x + a.width - 1 &&
  a.y < b.y + b.height - 1 &&
  b.y < a.y + a.height - 1;

/** Pairs of seat boxes (and the board) that overlap on screen. */
export async function overlapping(page: Page): Promise<string[]> {
  const seats = page.locator('[data-testid^="seat-"]');
  const boxes: [string, Box][] = [];
  for (const s of await seats.all()) {
    const box = await s.boundingBox();
    if (box) boxes.push([(await s.getAttribute('data-testid'))!, box]);
  }
  const board = await page.getByTestId('board').boundingBox();
  if (board && board.width > 0) boxes.push(['board', board]);
  const dealer = await page.getByTestId('dealer-portrait').boundingBox();
  // The rail hides the bottom of the picture; leave that part out.
  if (dealer) boxes.push(['dealer', { ...dealer, height: dealer.height * 0.8 }]);
  const line = await page.getByTestId('dealer-line').boundingBox();
  if (line) boxes.push(['dealer-line', line]);
  const found: string[] = [];
  for (let i = 0; i < boxes.length; i++)
    for (let j = i + 1; j < boxes.length; j++)
      if (overlaps(boxes[i]![1], boxes[j]![1])) found.push(`${boxes[i]![0]} / ${boxes[j]![0]}`);
  return found;
}

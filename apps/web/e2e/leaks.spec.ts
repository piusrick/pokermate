import { expect, test } from './fixtures';
import { startFastGame, waitForHero } from './helpers';
import type { Page } from '@playwright/test';

/** Play hands by calling every bet, then store each one 12 times over so habits show up. */
async function playLoosely(page: Page, count: number): Promise<void> {
  await startFastGame(page);
  for (let done = 0; done < count;) {
    if ((await waitForHero(page)) === 'turn') {
      await page.keyboard.press('c');
      await page.waitForTimeout(20);
      continue;
    }
    if (++done < count) await page.getByRole('button', { name: 'Next hand' }).click();
  }
  await page.evaluate(
    () =>
      new Promise<void>((resolve, reject) => {
        const open = indexedDB.open('pokermate');
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const tx = open.result.transaction('hands', 'readwrite');
          const store = tx.objectStore('hands');
          const all = store.getAll();
          all.onsuccess = () => {
            for (const h of all.result as { id: string }[])
              for (let i = 1; i < 12; i++) store.put({ ...h, id: `${h.id}-copy${i}` });
          };
          tx.oncomplete = () => {
            open.result.close();
            resolve();
          };
          tx.onerror = () => reject(tx.error);
        };
      }),
  );
}

for (const [name, viewport] of [
  ['computer', { width: 1280, height: 900 }],
  ['phone', { width: 390, height: 844 }],
] as const)
  test.describe(name, () => {
    test.use({ viewport });
    test('My leaks: Practise this opens the matching drill and topic', async ({
      page,
      pageErrors,
    }) => {
      await playLoosely(page, 8);
      await page.goto('/stats');
      const panel = page.getByTestId('my-leaks');
      await expect(panel).toHaveAttribute('data-finished', 'true', { timeout: 30_000 });
      const leak = panel.locator('ol > li').first();
      await expect(leak.getByTestId('leak-count')).toHaveText(/^\d+ of \d+ times/);

      // A worst hand opens in the replayer at the decision.
      const hand = leak.getByRole('link', { name: /^Hand 1/ });
      const step = new URL((await hand.getAttribute('href'))!, page.url()).searchParams.get('step');
      await hand.click();
      await expect(page.getByTestId('replay-step')).toHaveText(new RegExp(`^Step ${step} of`));
      await page.goBack();

      const practise = leak.getByRole('link', { name: 'Practise this' });
      const url = new URL((await practise.getAttribute('href'))!, page.url());
      await practise.click();
      await expect(page).toHaveURL(url.href);
      const names: Record<string, string> = {
        open: 'First in (open)',
        vsOpen: 'Facing an open',
        vs3bet: 'Facing a 3-bet',
        facingBet: 'Facing a bet',
        value: 'Ahead, no bet yet',
        bluffs: 'Weak hand, no bet yet',
        cbet: 'You raised before the flop',
      };
      const choice = url.searchParams.get('group') ?? url.searchParams.get('topic')!;
      await expect(page.getByRole('button', { name: names[choice]!, exact: true })).toHaveAttribute(
        'aria-pressed',
        'true',
      );
      expect(pageErrors).toEqual([]);
    });
  });

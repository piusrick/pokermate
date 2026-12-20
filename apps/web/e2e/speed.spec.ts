import { expect, test } from '@playwright/test';

type Hooks = {
  evaluate: (cards: number[]) => number;
};

test('hand evaluator runs at least 1,000,000 evaluations per second in Chromium', async ({
  page,
  browserName,
}) => {
  await page.goto('/');
  await page.waitForFunction(() => '__pokermate' in globalThis);
  const perSecond = await page.evaluate(() => {
    const { evaluate } = (globalThis as unknown as { __pokermate: Hooks }).__pokermate;
    // Fixed pseudo-random 7-card hands (a small LCG keeps the test deterministic).
    let x = 12345;
    const next = () => (x = (Math.imul(x, 1103515245) + 12345) >>> 0);
    const hands: number[][] = [];
    while (hands.length < 20_000) {
      const set = new Set<number>();
      while (set.size < 7) set.add(next() % 52);
      hands.push([...set]);
    }
    for (const h of hands) evaluate(h); // warm up
    const rounds = 50;
    const start = performance.now();
    let sink = 0;
    for (let r = 0; r < rounds; r++) for (const h of hands) sink ^= evaluate(h);
    const seconds = (performance.now() - start) / 1000;
    return sink === -1 ? 0 : Math.round((rounds * hands.length) / seconds);
  });
  console.log(
    `${browserName}: ${perSecond.toLocaleString('en-AU')} seven-card evaluations per second`,
  );
  test.info().annotations.push({ type: 'evaluations per second', description: String(perSecond) });
  // The spec target is for desktop Chrome; other engines are reported only.
  if (browserName === 'chromium') expect(perSecond).toBeGreaterThanOrEqual(1_000_000);
  else expect(perSecond).toBeGreaterThan(0);
});

test('a postflop bot decision takes under 200 ms in the browser', async ({ page, browserName }) => {
  await page.goto('/');
  await page.waitForFunction(() => '__pokermate' in globalThis);
  const worstMs = await page.evaluate(() => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const h = (globalThis as any).__pokermate;
    const seats = [0, 1, 2].map((seat) => ({
      seat,
      name: `p${seat}`,
      isHero: false,
      stack: 10_000,
    }));
    let worst = 0;
    for (let i = 0; i < 30; i++) {
      const seed = (i + 1).toString(16).padStart(32, '0');
      let s = h.createHand({ tableSize: 3, buttonSeat: 2, seats }, { seed });
      // Everyone limps and checks to the flop, three-way: the most equity work for a bot.
      s = h.applyAction(s, { type: 'call', amount: 100 }).state;
      s = h.applyAction(s, { type: 'call', amount: 50 }).state;
      s = h.applyAction(s, { type: 'check' }).state;
      const seat = s.toAct;
      for (const profileId of ['nit', 'tag', 'lag', 'station', 'maniac', 'regular']) {
        const start = performance.now();
        h.decideNow({
          profileId,
          difficulty: 'medium',
          view: h.playerView(s, seat),
          legal: h.legalActions(s),
          seed,
        });
        worst = Math.max(worst, performance.now() - start);
      }
    }
    return Math.round(worst);
  });
  console.log(`${browserName}: slowest postflop bot decision ${worstMs} ms`);
  expect(worstMs).toBeLessThan(200);
});

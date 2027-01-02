import { expect, it } from 'vitest';
import {
  applyAction,
  createHand,
  generateSeed,
  legalActions,
  playerView,
  seededRng,
  type HandConfig,
} from '@pokermate/engine';
import { createBot, PROFILE_IDS } from '@pokermate/bots';
import typesJson from '../../../data/stats/leak-types.json';
import { myLeaks, type LeakTypesFile, type ReviewedHand } from '../../stats/src/index';
import { reviewHand, type ReviewHand } from '../src/index';
import { pack } from './helpers';

it('5,000 stored hands are analysed without freezing the screen', () => {
  const rng = seededRng('0000000000000000000000000000000a');
  const hands: ReviewHand[] = Array.from({ length: 5000 }, (_, i) => {
    const table: HandConfig = {
      tableSize: 6,
      buttonSeat: i % 6,
      smallBlind: 150,
      bigBlind: 300,
      seats: Array.from({ length: 6 }, (_s, seat) => ({
        seat,
        name: `p${seat}`,
        isHero: seat === 0,
        stack: 30_000,
      })),
    };
    const styles = Object.fromEntries(
      [0, 1, 2, 3, 4, 5].map((s) => [s, PROFILE_IDS[(i + s) % PROFILE_IDS.length]!]),
    );
    let hand = createHand(table, { seed: generateSeed(rng) });
    while (hand.status === 'betting') {
      const seat = hand.toAct!;
      const action = createBot(styles[seat]!).decide(
        playerView(hand, seat),
        legalActions(hand)!,
        rng,
      );
      const res = applyAction(hand, action);
      if (!res.ok) throw new Error(res.error.message);
      hand = res.state;
    }
    const [a, b] = hand.players[0]!.hole;
    return {
      id: `h${i}`,
      table,
      heroCards: [a, b],
      board: [...hand.board],
      actions: hand.actions.map((x) => x.action),
      styles,
    };
  });

  // The judging runs in a background worker, 20 hands at a time.
  const done: ReviewedHand[] = [];
  let slowest = 0;
  const started = performance.now();
  for (let i = 0; i < hands.length; i += 20) {
    const t = performance.now();
    for (const h of hands.slice(i, i + 20)) done.push({ id: h.id, decisions: reviewHand(h, pack) });
    slowest = Math.max(slowest, performance.now() - t);
  }
  const total = performance.now() - started;
  // Only the grouping runs on the screen's own thread.
  const t = performance.now();
  const report = myLeaks(done, typesJson as unknown as LeakTypesFile);
  const grouping = performance.now() - t;
  console.log(
    `5,000 hands: ${(total / 1000).toFixed(1)} s in the background, slowest 20 hands ${slowest.toFixed(0)} ms, grouping ${grouping.toFixed(0)} ms`,
  );
  expect(report.hands).toBe(5000);
  expect(report.leaks.length).toBeGreaterThan(3);
  expect(slowest).toBeLessThan(5000);
  expect(grouping).toBeLessThan(250);
});

import { describe, expect, it } from 'vitest';
import { seededRng, type Rng } from '@pokermate/engine';
import { Harness } from './harness';

// Spec private room test: ten simulated players, 1,000 hands (about 30 seconds; run by `pnpm test:slow`).
describe('ten players, 1,000 hands', () => {
  it('chips are conserved and every browser stays in step with the server', () => {
    const rng: Rng = seededRng('5eed5eed5eed5eed5eed5eed5eed5eed');
    const h = new Harness({ deckRng: () => rng });
    const { players } = h.table(10, { rebuy: 'auto' });
    players.forEach((p) => {
      p.keep = false;
      h.watchForLeaks(p);
    });
    let hands = 0;
    let lastId = '';
    while (hands < 1000) {
      const hand = h.room.hand!;
      if (hand.config.meta.id !== lastId) {
        lastId = hand.config.meta.id;
        hands++;
      }
      if (hand.status === 'complete') {
        h.clock.advance(0);
        continue;
      }
      for (const p of players) expect(h.inSync(p)).toBe(true);
      if (hand.status === 'choosing') {
        const runs = 1 + (rng.nextUint32() % 3);
        h.runIt(players, runs);
        expect(h.room.hand!.result!.boards?.length ?? 1).toBe(runs);
        const { onTable, bought } = h.room.chipsAccounted();
        expect(onTable).toBe(bought);
        continue;
      }
      const who = h.actor(players);
      // The browser picks from what its own view says is legal.
      const legal = who.last('view')!.view.legal!;
      const r = rng.nextUint32() % 10;
      const action =
        r < 2 && !legal.canCheck
          ? { type: 'fold' }
          : r < 4 && legal.raise
            ? { type: 'raise', to: legal.raise.min }
            : r < 5 && legal.bet
              ? { type: 'bet', amount: legal.bet.min }
              : legal.canCheck
                ? { type: 'check' }
                : legal.call
                  ? { type: 'call', amount: legal.call.amount }
                  : { type: 'allIn', to: legal.allIn!.to };
      who.say({ t: 'act', handId: hand.config.meta.id, action });
      if (h.room.hand!.status === 'complete') {
        const { onTable, bought } = h.room.chipsAccounted();
        expect(onTable).toBe(bought);
      }
    }
    for (const p of players) expect(p.leaks).toEqual([]);
    expect(h.store.countHands(h.room.id)).toBeGreaterThanOrEqual(999);
  }, 120_000);
});

import * as fc from 'fast-check';
import { describe, it } from 'vitest';
import { checkRandomHand, randomHandArb } from './randomHands';

// Quick version for every local run; the 100,000-hand run is in properties.slow.test.ts.
describe('engine invariants over random hands (quick run)', () => {
  it('property: chips conserved, no negative stack, pots equal contributions, netResult sums to zero, hand ends, replay identical, illegal actions rejected', () => {
    fc.assert(
      fc.property(randomHandArb, (hand) => checkRandomHand(hand)),
      {
        numRuns: 1000,
        seed: 20261219,
      },
    );
  });
});

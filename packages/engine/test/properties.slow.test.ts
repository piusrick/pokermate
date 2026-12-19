import * as fc from 'fast-check';
import { describe, it } from 'vitest';
import { checkRandomHand, randomHandArb } from './randomHands';

// docs/SPEC.md, Testing part 3: at least 100,000 random hands with random legal actions and stacks.
// Each named property is checked inside checkRandomHand on every hand.
describe('engine invariants over 100,000 random hands (slow)', () => {
  it('property: total chips are unchanged after every hand; no stack goes negative; pots equal total contributions; netResult sums to zero; every hand ends within a fixed maximum number of actions; replaying the stored seed and actions gives the identical result and history; a random illegal action is always rejected and leaves the state unchanged', () => {
    fc.assert(
      fc.property(randomHandArb, (hand) => checkRandomHand(hand)),
      { numRuns: 100_000 },
    );
  });
});

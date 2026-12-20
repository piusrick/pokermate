import { describe, expect, it } from 'vitest';
import { summarise, type StoredHand } from './summary';

const hand = (net: number) =>
  ({
    id: String(net),
    isReplay: false,
    flagged: false,
    heroSeat: 0,
    bigBlind: 300,
    netResult: { 0: net },
    actions: [],
  }) as unknown as StoredHand;

describe('session summary', () => {
  it('rounds big blinds half away from zero, like History and Stats', () => {
    // -24,105 chips at 300 a big blind is -80.35bb: shown as -80.4, not -80.3.
    expect(summarise([hand(-24_000), hand(-105)]).netBb).toBe(-80.4);
    expect(summarise([hand(24_000), hand(105)]).netBb).toBe(80.4);
    // Many small results that sum to exactly -0.05bb still round away from zero.
    expect(summarise([hand(-15)]).netBb).toBe(-0.1);
  });
});

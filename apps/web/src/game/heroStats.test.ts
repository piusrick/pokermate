import { describe, expect, it } from 'vitest';
import {
  applyAction,
  createHand,
  handHistory as engineHistory,
  timeoutAction,
  type HandState,
} from '@pokermate/engine';
import type { Action } from '@pokermate/shared';
import { addCounts, EMPTY_COUNTS, handCounts, pct } from './heroStats';

// 6-max, button seat 5: seat 0 SB, 1 BB, 2 UTG, 3 HJ, 4 CO, 5 BTN.
function play(actions: Action[]): HandState {
  let s = createHand(
    {
      tableSize: 6,
      buttonSeat: 5,
      seats: Array.from({ length: 6 }, (_, seat) => ({
        seat,
        name: `p${seat}`,
        isHero: false,
        stack: 30_000,
      })),
      smallBlind: 150,
      bigBlind: 300,
    },
    { seed: '0123456789abcdef0123456789abcdef' },
  );
  for (const a of actions) {
    const r = applyAction(s, a);
    if (!r.ok) throw new Error(`${JSON.stringify(a)}: ${r.error.message}`);
    s = r.state;
  }
  return s;
}
/** Finish the hand (check or fold for everyone) so it has a history. */
function handHistory(s: HandState) {
  let state = s;
  while (state.status === 'betting') {
    const r = applyAction(state, timeoutAction(state));
    if (!r.ok) throw new Error(r.error.message);
    state = r.state;
  }
  return engineHistory(state);
}
const fold: Action = { type: 'fold' };
const check: Action = { type: 'check' };

describe('hero stats', () => {
  it('steal: first in from the button and raising counts; a limp in front removes the chance', () => {
    const steal = handHistory(play([fold, fold, fold, { type: 'raise', to: 750 }]));
    expect(handCounts(steal, 5)).toMatchObject({ stealChances: 1, steals: 1, vpip: 1, pfr: 1 });
    const limped = handHistory(
      play([fold, fold, { type: 'call', amount: 300 }, { type: 'raise', to: 1200 }]),
    );
    expect(handCounts(limped, 5)).toMatchObject({ stealChances: 0, steals: 0, pfr: 1 });
    // UTG is not a steal seat.
    expect(handCounts(handHistory(play([{ type: 'raise', to: 750 }])), 2).stealChances).toBe(0);
  });

  it('3-bet: facing one raise and re-raising counts; just calling is a chance not taken', () => {
    const threeBet = handHistory(
      play([
        { type: 'raise', to: 750 },
        { type: 'raise', to: 2400 },
      ]),
    );
    expect(handCounts(threeBet, 3)).toMatchObject({ threeBetChances: 1, threeBets: 1 });
    const flat = handHistory(
      play([
        { type: 'raise', to: 750 },
        { type: 'call', amount: 750 },
      ]),
    );
    expect(handCounts(flat, 3)).toMatchObject({
      threeBetChances: 1,
      threeBets: 0,
      vpip: 1,
      pfr: 0,
    });
    // Facing a 3-bet is not a 3-bet chance.
    const facing4 = handHistory(
      play([{ type: 'raise', to: 750 }, { type: 'raise', to: 2400 }, fold]),
    );
    expect(handCounts(facing4, 4).threeBetChances).toBe(0);
  });

  it('check-raise: check, face a bet on the same street, raise', () => {
    // Blinds only: SB calls, BB checks; flop SB checks, BB bets, SB raises.
    const s = play([
      fold,
      fold,
      fold,
      fold,
      { type: 'call', amount: 150 },
      check,
      check,
      { type: 'bet', amount: 300 },
      { type: 'raise', to: 1200 },
    ]);
    expect(handCounts(handHistory(s), 0)).toMatchObject({ checkRaiseChances: 1, checkRaises: 1 });
    expect(handCounts(handHistory(s), 1)).toMatchObject({ checkRaiseChances: 0 });
  });

  it('percentages add up across hands and show nothing without a chance', () => {
    const a = { ...EMPTY_COUNTS, hands: 1, threeBetChances: 1, threeBets: 1 };
    const b = { ...EMPTY_COUNTS, hands: 1, threeBetChances: 1 };
    const sum = addCounts(a, b);
    expect(sum.hands).toBe(2);
    expect(pct(sum.threeBets, sum.threeBetChances)).toBe(50);
    expect(pct(0, 0)).toBeNull();
  });
});

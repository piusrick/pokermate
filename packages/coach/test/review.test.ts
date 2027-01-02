import { describe, expect, it } from 'vitest';
import type { Action } from '@pokermate/shared';
import { arrangeDeck, createHand, type HandConfig } from '@pokermate/engine';
import { callValue, judgeSpot, reviewHand, type ReviewHand } from '../src/index';
import { b, BB, c, f, k, pack, r, viewAfter } from './helpers';

describe('what a call is worth', () => {
  it('call and fold costs match five hand-worked examples', () => {
    const bb = (chips: number) => chips / 300;
    // 1 and 2. UTG opens to 900 and the big blind calls 600 into 1,350: a final pot of 1,950.
    const open = viewAfter(BB, [r(900), f, f, f, f]);
    expect(bb(callValue(open, 0.25))).toBeCloseTo((0.25 * 1950 - 600) / 300, 9); // -0.375bb
    expect(bb(callValue(open, 0.4))).toBeCloseTo(0.6, 9);
    // 3. Two opponents already in for 900 each: 600 for a final pot of 2,850.
    const multiway = viewAfter(BB, [r(900), f, c(900), f, f]);
    expect(bb(callValue(multiway, 0.2))).toBeCloseTo(-0.1, 9);
    // 4. A pot-sized flop bet of 1,950: 1,950 for a final pot of 5,850.
    const flop = viewAfter(BB, [r(900), f, f, f, f, c(600), k, b(1950)], {}, 'Kh 7h 2c');
    expect(bb(callValue(flop, 0.2))).toBeCloseTo(-2.6, 9);
    // 5. The same bet with only 450 left: you can win 1,350 from UTG, your own 1,350 and 150.
    const short = {
      ...flop,
      players: flop.players.map((p) => (p.seat === BB ? { ...p, stack: 450 } : p)),
    };
    expect(bb(callValue(short, 0.25))).toBeCloseTo((0.25 * 2850 - 450) / 300, 9); // 0.875bb
  });
});

/** The player (seat 0) in the big blind against a tight-aggressive opener under the gun. */
function bigBlindHand(cards: string, board: string, actions: Action[]): ReviewHand {
  const table: HandConfig = {
    tableSize: 6,
    buttonSeat: 4,
    smallBlind: 150,
    bigBlind: 300,
    seats: Array.from({ length: 6 }, (_, seat) => ({
      seat,
      name: `p${seat}`,
      isHero: seat === 0,
      stack: 30_000,
    })),
  };
  return {
    id: 'h',
    table,
    heroCards: cards.split(' ') as ReviewHand['heroCards'],
    board: board ? (board.split(' ') as ReviewHand['board']) : [],
    actions,
    styles: { 1: 'tag', 2: 'tag', 3: 'tag', 4: 'tag', 5: 'tag' },
  };
}

describe('comparing a hand with the coach', () => {
  // UTG opens, the big blind calls; UTG bets big on every street.
  const line = [r(900), f, f, f, f, c(600), k, b(1950), c(1950), k, b(5850), c(5850), k, b(15_000)];

  it('a bad call is found and priced from the winning chance and the pot odds', () => {
    const hand = bigBlindHand('7h 6h', 'Ks Qd 2c 9s 3d', [...line, c(15_000)]);
    const all = reviewHand(hand, pack);
    expect(all.map((d) => d.street)).toEqual([
      'preflop',
      'flop',
      'flop',
      'turn',
      'turn',
      'river',
      'river',
    ]);
    const river = all.at(-1)!;
    expect(river).toMatchObject({
      index: 14,
      facing: 'bet',
      position: 'BB',
      coach: 'fold',
      accepted: ['fold'],
      played: 'call',
    });
    const judged = judgeSpot({ ...hand, source: 'own', actions: hand.actions.slice(0, 14) }, pack)!;
    const equity = judged.advice.why.facts!.equity;
    // Final pot: 150 + 2 x (900 + 1,950 + 5,850 + 15,000) = 47,550.
    expect(river.costBb).toBeCloseTo((15_000 - equity * 47_550) / 300, 6);
    expect(river.costBb).toBeGreaterThan(30);
  });

  it("the result of the hand and the opponents' cards play no part", () => {
    const hand = bigBlindHand('7h 6h', 'Ks Qd 2c 9s 3d', [...line, c(15_000)]);
    // The review input has no place for other players' cards or a result; asking twice is the same.
    expect(Object.keys(hand)).not.toContain('holeCards');
    expect(reviewHand(hand, pack)).toEqual(reviewHand(hand, pack));
  });

  it('a right call costs nothing; a raise or a missed bet has no price', () => {
    const good = reviewHand(bigBlindHand('Kh Qh', 'Ks Qd 2c 9s 3d', [...line, c(15_000)]), pack);
    for (const d of good) if (d.accepted.includes(d.played)) expect(d.costBb).toBeNull();
    const checked = good.find((d) => d.street === 'flop' && d.facing === 'none')!;
    expect(checked.played).toBe('check');
    expect(checked.costBb).toBeNull();
  });

  it('a play the chart mixes in often enough is accepted', () => {
    const chart = pack.charts.find((x) => x.spot.heroPos === 'UTG' && x.spot.actionBefore === '')!;
    const mixed = {
      ...pack,
      charts: [
        {
          ...chart,
          cells: [{ hand: 'A5o', freqs: { fold: 0.6, raise: 0.4 } }],
        } as unknown as typeof chart,
      ],
    };
    const hand = { ...bigBlindHand('Ah 5d', '', [r(750)]) };
    hand.table = { ...hand.table, buttonSeat: 3 };
    // Seat 0 is first to act when the button is three seats before it.
    expect(createHand(hand.table, { deck: arrangeDeck(hand.table, {}) }).toAct).toBe(0);
    expect(reviewHand(hand, mixed)[0]).toMatchObject({
      position: 'UTG',
      facing: 'none',
      coach: 'fold',
      accepted: ['fold', 'raise'],
      played: 'raise',
    });
  });

  it('a hand that cannot be rebuilt gives no decisions', () => {
    expect(reviewHand(bigBlindHand('7h 7h', '', [f]), pack)).toEqual([]);
  });
});

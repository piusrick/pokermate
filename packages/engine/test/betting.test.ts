import { describe, expect, it } from 'vitest';
import { applyAction, legalActions } from '../src/index';
import { expectError, finalStacks, play, setup } from './helpers';

const headsUpFlop = (stacks = [10000, 10000]) => play(setup({ stacks, button: 0 }), 'c', 'x');
const threeWayFlop = (stacks = [10000, 10000, 10000]) =>
  play(setup({ stacks, button: 0 }), 'c', 'c', 'x');

describe('minimum bet (Betting, rule 1)', () => {
  it('minimum opening bet on any street is one big blind', () => {
    expect(legalActions(headsUpFlop())!.bet).toEqual({ min: 100, max: 9900 });
    const big = play(setup({ stacks: [10000, 10000], smallBlind: 100, bigBlind: 200 }), 'c', 'x');
    expect(legalActions(big)!.bet).toEqual({ min: 200, max: 9800 });
  });

  it('a bet below one big blind that is not all-in is rejected with a typed error', () => {
    expectError(headsUpFlop(), { type: 'bet', amount: 50 }, 'BELOW_MINIMUM');
  });
});

describe('minimum raise (Betting, rule 2)', () => {
  it('minimum raise carries the increment forward (bet 100, raise to 400, next minimum is 700)', () => {
    const s = play(threeWayFlop(), 'b100', 'r400');
    expect(s.toAct).toBe(0);
    expect(legalActions(s)!.raise).toEqual({ min: 700, max: 9900 });
    expectError(s, { type: 'raise', to: 600 }, 'BELOW_MINIMUM');
    expect(applyAction(s, { type: 'raise', to: 700 }).ok).toBe(true);
  });

  it('minimum raise resets to one big blind on each new street', () => {
    expect(legalActions(setup({ stacks: [10000, 10000, 10000] }))!.raise!.min).toBe(200);
    const turn = play(threeWayFlop(), 'b100', 'r400', 'c', 'c');
    expect(turn.street).toBe('turn');
    expect(legalActions(turn)!.bet!.min).toBe(100);
  });

  it('a raise below the minimum that is not all-in is rejected', () => {
    const s = setup({ stacks: [10000, 10000, 10000, 10000, 10000, 10000] });
    expectError(s, { type: 'raise', to: 150 }, 'BELOW_MINIMUM');
  });
});

describe('all-in for less (Betting, rule 3)', () => {
  it('a player may go all-in for less than a minimum raise', () => {
    // Seat 2 has 500 left on the flop; facing a 400 bet the minimum raise is to 800.
    const s = play(threeWayFlop([10000, 10000, 600]), 'b400');
    const legal = legalActions(s)!;
    expect(legal.seat).toBe(2);
    expect(legal.raise).toBeNull();
    expect(legal.allIn).toEqual({ to: 500 });
    const after = play(s, 'a');
    expect(after.players.find((p) => p.seat === 2)!.allIn).toBe(true);
    expect(after.currentBet).toBe(500);
  });

  it('a player may go all-in for less than the amount to call', () => {
    const s = play(threeWayFlop([10000, 10000, 400]), 'b400');
    const legal = legalActions(s)!;
    expect(legal.call).toEqual({ amount: 300 });
    expect(legal.allIn).toEqual({ to: 300 });
    const after = play(s, 'c');
    expect(after.players.find((p) => p.seat === 2)!.allIn).toBe(true);
    expect(after.currentBet).toBe(400);
  });

  it('a player with less than one big blind may open all-in', () => {
    const s = headsUpFlop([10000, 160]);
    const legal = legalActions(s)!;
    expect(legal.seat).toBe(1);
    expect(legal.bet).toBeNull();
    expect(legal.allIn).toEqual({ to: 60 });
    const after = play(s, 'a');
    expect(legalActions(after)!.call).toEqual({ amount: 60 });
  });
});

describe('short all-in (Betting, rule 4)', () => {
  // Seat 2 has 150 left on the flop. Seat 1 bets 100, seat 2 is all-in for 150 (+50, short).
  const shortAllIn = () => play(threeWayFlop([10000, 10000, 250]), 'b100', 'a');

  it('short all-in raise does not reopen betting for players who already acted: call or fold only', () => {
    const s = play(shortAllIn(), 'c');
    const legal = legalActions(s)!;
    expect(legal.seat).toBe(1);
    expect(legal.call).toEqual({ amount: 50 });
    expect(legal.raise).toBeNull();
    expect(legal.allIn).toBeNull();
    expectError(s, { type: 'raise', to: 400 }, 'ILLEGAL_ACTION');
    expectError(s, { type: 'allIn', to: 9900 }, 'ILLEGAL_ACTION');
  });

  it('short all-in raise does allow raising for a player who has not yet acted', () => {
    const legal = legalActions(shortAllIn())!;
    expect(legal.seat).toBe(0);
    expect(legal.raise).toEqual({ min: 250, max: 9900 });
  });

  it('two short all-ins that together make a full raise reopen betting', () => {
    // Four-handed. Flop stacks: seat 2 has 160, seat 3 has 220.
    const s = play(
      setup({ stacks: [10000, 10000, 260, 320], button: 0 }),
      'c',
      'c',
      'c',
      'x', // preflop: 3, 0, 1 call; 2 checks
      'b100',
      'a',
      'a',
      'c', // flop: 1 bets 100; 2 all-in 160; 3 all-in 220; 0 calls
    );
    const legal = legalActions(s)!;
    expect(legal.seat).toBe(1);
    expect(legal.raise).toEqual({ min: 320, max: 9900 });
  });
});

describe('end of a betting round (Betting, rule 5)', () => {
  it('round ends when every player not all-in has acted and matched the highest bet', () => {
    const s = play(threeWayFlop(), 'b100', 'c');
    expect(s.street).toBe('flop');
    expect(play(s, 'c').street).toBe('turn');
  });

  it('round does not end before the big blind has used the option', () => {
    const s = play(setup({ stacks: [10000, 10000] }), 'c');
    expect(s.street).toBe('preflop');
    expect(s.toAct).toBe(1);
  });

  it('a single player with chips left, facing no bet, is not asked to act when everyone else is all-in', () => {
    const s = play(setup({ stacks: [10000, 10000, 300] }), 'c', 'c', 'a', 'c', 'f');
    expect(s.status).toBe('complete');
    expect(s.board).toHaveLength(5);
    expect(s.actions.filter((a) => a.street !== 'preflop')).toEqual([]);
  });
});

describe('uncalled bets (Betting, rule 6)', () => {
  it('uncalled bet is returned to the bettor when everyone else folds', () => {
    const s = play(headsUpFlop(), 'b500', 'f');
    expect(s.result!.returned).toEqual({ seat: 1, amount: 500 });
    expect(finalStacks(s)).toEqual({ 0: 9900, 1: 10100 });
  });

  it('uncalled part of an all-in over a smaller stack is returned before showdown', () => {
    const s = play(setup({ stacks: [10000, 3000] }), 'a', 'c');
    expect(s.result!.returned).toEqual({ seat: 0, amount: 7000 });
    expect(s.result!.pots).toHaveLength(1);
    expect(s.result!.pots[0]!.amount).toBe(6000);
    const f = finalStacks(s);
    expect(f[0]! + f[1]!).toBe(13000);
  });
});

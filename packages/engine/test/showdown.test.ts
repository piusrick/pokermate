import { describe, expect, it } from 'vitest';
import { handHistory } from '../src/index';
import { finalStacks, play, setup } from './helpers';

const toRiver = (n = 3) =>
  play(
    setup({ stacks: Array(n).fill(10000) as number[] }),
    ...Array(n - 1).fill('c'),
    'x', // preflop
    ...Array(n).fill('x'), // flop
    ...Array(n).fill('x'), // turn
  );

describe('showdown order (Pots and showdown, rule 3)', () => {
  it('showdown order: last aggressor on the river shows first', () => {
    const s = play(toRiver(), 'x', 'b100', 'c', 'c');
    expect(s.result!.showdown!.order[0]).toBe(2);
  });

  it('showdown order: when the river checks through, the first active player left of the button shows first', () => {
    expect(play(toRiver(), 'x', 'x', 'x').result!.showdown!.order).toEqual([1, 2, 0]);
    // With the small blind folded, the big blind is first left of the button.
    const s = play(
      setup({ stacks: [10000, 10000, 10000] }),
      'c',
      'f',
      'x',
      'x',
      'x',
      'x',
      'x',
      'x',
      'x',
    );
    expect(s.result!.showdown!.order).toEqual([2, 0]);
  });

  it('showdown order: the other players follow clockwise from the first to show', () => {
    const s = play(toRiver(4), 'x', 'x', 'b100', 'c', 'c', 'c');
    expect(s.result!.showdown!.order).toEqual([3, 0, 1, 2]);
  });

  it('showdown order: after an all-in run-out, the last aggressor of the final betting round shows first', () => {
    const s = play(
      setup({ stacks: [10000, 10000, 10000] }),
      'c',
      'c',
      'x',
      'x',
      'x',
      'a',
      'c',
      'c',
    );
    expect(s.result!.showdown!.order).toEqual([0, 1, 2]);
    // Everyone is all-in, so every hand is shown and nobody mucks.
    expect(s.result!.showdown!.mucked).toEqual([]);
    expect([...s.result!.showdown!.shown].sort()).toEqual([0, 1, 2]);
  });
});

describe('mucking (Pots and showdown, rule 4)', () => {
  it("losing bot hands are marked mucked, and every seat's hole cards are still saved in the history", () => {
    const s = play(
      setup({
        stacks: [10000, 10000, 10000],
        holes: { 0: '2c7d', 1: 'KsKh', 2: 'AsAh' },
        board: 'Qd 9c 4h 3s 8d',
      }),
      'c',
      'c',
      'x',
      'x',
      'x',
      'x',
      'x',
      'x',
      'x',
      'x',
      'x',
      'x',
    );
    const sd = s.result!.showdown!;
    expect(sd.order).toEqual([1, 2, 0]);
    expect(sd.shown).toEqual([1, 2]); // first to show, then the winner
    expect(sd.mucked).toEqual([0]);
    const h = handHistory(s);
    expect(h.holeCards).toEqual({ 0: ['2c', '7d'], 1: ['Ks', 'Kh'], 2: ['As', 'Ah'] });
  });
});

describe('split pots (Pots and showdown, rule 5)', () => {
  it('equal hands split the pot equally', () => {
    const s = play(
      setup({ stacks: [10000, 10000], holes: { 0: 'AsKd', 1: 'AhKc' }, board: 'Qs Jh Th 3c 2d' }),
      'c',
      'x',
      'x',
      'x',
      'x',
      'x',
      'x',
      'x',
    );
    expect(s.result!.pots[0]!.winners).toEqual([0, 1]);
    expect(finalStacks(s)).toEqual({ 0: 10000, 1: 10000 });
  });

  it('split pot with an odd chip: the odd chip goes to the first winner left of the button', () => {
    // Small blind 25 folds, so the pot is 225. Seats 0 and 2 split 112 each; seat 2 gets the odd chip.
    const s = play(
      setup({ stacks: [10000, 10000, 10000], smallBlind: 25, board: 'AsKsQsJsTs' }),
      'c',
      'f',
      'x',
      'x',
      'x',
      'x',
      'x',
      'x',
      'x',
    );
    expect(s.result!.pots[0]!.amount).toBe(225);
    expect(finalStacks(s)).toEqual({ 0: 10012, 1: 9975, 2: 10013 });
  });

  it('three-way split with two odd chips: one each to the first two winners left of the button', () => {
    // Pot 320 split three ways: 106 each, odd chips to seats 2 and 3.
    const s = play(
      setup({ stacks: [10000, 10000, 10000, 10000], smallBlind: 20, board: 'AsKsQsJsTs' }),
      'c',
      'c',
      'f',
      'x',
      'x',
      'x',
      'x',
      'x',
      'x',
      'x',
      'x',
      'x',
      'x',
    );
    expect(s.result!.pots[0]!.amount).toBe(320);
    expect(finalStacks(s)).toEqual({ 0: 10006, 1: 9980, 2: 10007, 3: 10007 });
  });

  it('each side pot is split on its own', () => {
    const s = play(
      setup({
        stacks: [1000, 5000, 5000],
        holes: { 0: 'AsAh', 1: 'KsQd', 2: 'KhQc' },
        board: 'Ad 7c 4h 2s 9d',
      }),
      'a',
      'a',
      'c',
    );
    expect(s.result!.pots.map((p) => [p.amount, p.winners])).toEqual([
      [3000, [0]],
      [8000, [1, 2]],
    ]);
    expect(finalStacks(s)).toEqual({ 0: 3000, 1: 4000, 2: 4000 });
  });

  it('board plays: every remaining player splits the pot', () => {
    const s = play(
      setup({ stacks: [10000, 10000, 10000], board: 'AsKsQsJsTs' }),
      'c',
      'c',
      'x',
      'x',
      'x',
      'x',
      'x',
      'x',
      'x',
      'x',
      'x',
      'x',
    );
    expect(s.result!.pots[0]!.winners).toEqual([0, 1, 2]);
    expect(s.result!.pots[0]!.winningHand).toBe('straightFlush As Ks Qs Js Ts');
    expect(finalStacks(s)).toEqual({ 0: 10000, 1: 10000, 2: 10000 });
  });
});

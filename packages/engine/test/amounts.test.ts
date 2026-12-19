import { describe, expect, it } from 'vitest';
import { createHand, handHistory } from '../src/index';
import { expectError, makeConfig, play, setup, totalChips } from './helpers';

function allNumbers(value: unknown, out: number[] = []): number[] {
  if (typeof value === 'number') out.push(value);
  else if (Array.isArray(value)) value.forEach((v) => allNumbers(v, out));
  else if (value && typeof value === 'object')
    Object.values(value).forEach((v) => allNumbers(v, out));
  return out;
}

const sidePotSplit = () =>
  play(
    setup({
      stacks: [1000, 5000, 5000],
      holes: { 0: 'AsAh', 1: 'KsQd', 2: 'KhQc' },
      board: 'Ad 7c 4h 2s 9d',
    }),
    'a',
    'a',
    'c',
  );

describe('amounts (Amounts, rules 1 and 3)', () => {
  it('every amount in the state and the history is an integer', () => {
    const s = play(setup({ stacks: [10000, 7777, 3333], smallBlind: 25 }), 'r333', 'a', 'c', 'c');
    for (const n of allNumbers(s)) expect(Number.isInteger(n)).toBe(true);
    for (const n of allNumbers(handHistory(s))) expect(Number.isInteger(n)).toBe(true);
  });

  it('bot games use a 50-chip small blind and a 100-chip big blind', () => {
    const s = setup({ stacks: [10000, 10000] });
    expect(s.smallBlind).toBe(50);
    expect(s.bigBlind).toBe(100);
    expect(s.posts.map((p) => p.amount)).toEqual([50, 100]);
  });

  it('a non-integer or negative action amount is rejected', () => {
    const s = setup({ stacks: [10000, 10000, 10000] });
    expectError(s, { type: 'raise', to: 250.5 }, 'INVALID_AMOUNT');
    expectError(s, { type: 'raise', to: -5 }, 'INVALID_AMOUNT');
    expectError(s, { type: 'call', amount: Number.NaN }, 'INVALID_AMOUNT');
    expect(() =>
      createHand(makeConfig({ stacks: [10000.5, 10000] }), { seed: 'ab'.repeat(16) }),
    ).toThrow();
    expect(() =>
      createHand(makeConfig({ stacks: [10000, 0] }), { seed: 'ab'.repeat(16) }),
    ).toThrow();
    expect(() =>
      createHand(makeConfig({ stacks: [10000, 10000], bigBlind: 99.5 }), { seed: 'ab'.repeat(16) }),
    ).toThrow();
  });

  it('total chips are the same before and after a hand with side pots and a split', () => {
    const s = sidePotSplit();
    const after = Object.values(s.result!.finalStacks).reduce((a, b) => a + b, 0);
    expect(after).toBe(11000);
    expect(totalChips(s)).toBe(11000);
  });

  it('netResult sums to zero for every hand in the named tests', () => {
    const h = handHistory(sidePotSplit());
    expect(h.netResult).toEqual({ 0: 2000, 1: -1000, 2: -1000 });
    expect(Object.values(h.netResult).reduce((a, b) => a + b, 0)).toBe(0);
  });
});

describe('hand history', () => {
  it('records seats, posts, every action, board, pots, winners and the seed', () => {
    const config = {
      ...makeConfig({ stacks: [10000, 10000, 10000] }),
      meta: {
        id: 'hand-1',
        sessionId: 'sess-1',
        mode: 'bots' as const,
        startedAt: '2026-12-19T10:00:00.000Z',
      },
    };
    const seed = '00112233445566778899aabbccddeeff';
    const s = play(createHand(config, { seed }), 'r300', 'c', 'f', 'b400', 'f');
    const h = handHistory(s);
    expect(h).toMatchObject({
      schemaVersion: 1,
      id: 'hand-1',
      sessionId: 'sess-1',
      mode: 'bots',
      startedAt: '2026-12-19T10:00:00.000Z',
      seed,
      tableSize: 3,
      bigBlind: 100,
      smallBlind: 50,
      buttonSeat: 0,
      tags: [],
      notes: '',
      flagged: false,
      showdown: null,
      returned: { seat: 1, amount: 400 },
      netResult: { 0: -300, 1: 400, 2: -100 },
    });
    expect(h.engineVersion).toMatch(/^\d+\.\d+\.\d+$/);
    expect(h.seats.map((x) => x.seat)).toEqual([0, 1, 2]);
    expect(h.seats.map((x) => x.stack)).toEqual([10000, 10000, 10000]);
    expect(h.actions.map((a) => [a.seq, a.street, a.seat, a.action.type])).toEqual([
      [1, 'preflop', 0, 'raise'],
      [2, 'preflop', 1, 'call'],
      [3, 'preflop', 2, 'fold'],
      [4, 'flop', 1, 'bet'],
      [5, 'flop', 0, 'fold'],
    ]);
    expect(h.actions[0]).toMatchObject({ potAfter: 450, stackAfter: 9700 });
    expect(h.board).toHaveLength(3);
    expect(h.pots).toEqual([{ amount: 700, eligibleSeats: [1], winners: [1] }]);
  });

  it('handHistory refuses an unfinished hand', () => {
    expect(() => handHistory(setup({ stacks: [10000, 10000] }))).toThrow();
  });
});

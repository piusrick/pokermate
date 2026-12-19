import { describe, expect, it } from 'vitest';
import { finalStacks, play, setup } from './helpers';

// Four-handed: button 0, SB 1, BB 2, UTG 3. Seat 3 covers everyone.
// Seat 0 all-in 1000, seat 1 all-in 3000, seat 2 all-in 6000.
const threeAllIns = () =>
  play(
    setup({
      stacks: [1000, 3000, 6000, 10000],
      holes: { 0: '8s8h', 1: 'AsAh', 2: 'QsQh', 3: 'JsTh' },
      board: 'Kd 8c 4h 2s 7d',
    }),
    'c',
    'a',
    'a',
    'a',
    'c',
  );

describe('side pots (Pots and showdown, rule 1)', () => {
  it('three-way all-in with three stack sizes: main pot plus two side pots with correct eligibility', () => {
    const s = threeAllIns();
    expect(s.status).toBe('complete');
    expect(
      s.result!.pots.map((p) => ({ amount: p.amount, eligibleSeats: p.eligibleSeats })),
    ).toEqual([
      { amount: 4000, eligibleSeats: [0, 1, 2, 3] },
      { amount: 6000, eligibleSeats: [1, 2, 3] },
      { amount: 6000, eligibleSeats: [2, 3] },
    ]);
  });

  it('side pot is won by a different player from the main pot', () => {
    const pots = threeAllIns().result!.pots;
    expect(pots.map((p) => p.winners)).toEqual([[0], [1], [2]]);
  });

  it('an all-in player can win only the pots they are eligible for', () => {
    // Seat 0 has the best hand (trip eights) but only covers the main pot.
    expect(finalStacks(threeAllIns())).toEqual({ 0: 4000, 1: 6000, 2: 6000, 3: 4000 });
  });

  it("folded players' chips stay in the pots but they are not eligible", () => {
    const s = play(
      setup({ stacks: [10000, 10000, 10000] }),
      'r300',
      'c',
      'f',
      'x',
      'x',
      'x',
      'x',
      'x',
      'x',
    );
    expect(s.result!.pots).toHaveLength(1);
    expect(s.result!.pots[0]!.amount).toBe(700);
    expect(s.result!.pots[0]!.eligibleSeats).toEqual([0, 1]);
  });

  it('equal all-in amounts make one pot, never an empty side pot', () => {
    const s = play(setup({ stacks: [2000, 2000, 10000] }), 'a', 'a', 'c');
    expect(s.result!.pots.map((p) => [p.amount, p.eligibleSeats])).toEqual([[6000, [0, 1, 2]]]);
  });
});

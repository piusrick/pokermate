import { describe, expect, it } from 'vitest';
import { play, setup } from './helpers';

describe('postflop (Blinds and order of action, rule 4)', () => {
  it('postflop: first to act is the first active player left of the button', () => {
    const s = play(
      setup({ stacks: [10000, 10000, 10000, 10000, 10000, 10000], button: 0 }),
      'c',
      'c',
      'c',
      'c',
      'c',
      'x',
    );
    expect(s.street).toBe('flop');
    expect(s.toAct).toBe(1);
  });

  it('postflop: folded and all-in players are skipped when choosing who acts first', () => {
    // Seat 1 (small blind) folds; seat 2 (big blind) is all-in for 300.
    const s = play(
      setup({ stacks: [10000, 10000, 300, 10000, 10000, 10000], button: 0 }),
      'c',
      'c',
      'c',
      'c',
      'f',
      'a',
      'c',
      'c',
      'c',
      'c',
    );
    expect(s.street).toBe('flop');
    expect(s.toAct).toBe(3);
  });
});

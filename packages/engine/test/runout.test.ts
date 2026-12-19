import { describe, expect, it } from 'vitest';
import { play, setup } from './helpers';

describe('all-in run-out (Pots and showdown, rule 2)', () => {
  it('all-in preflop: flop, turn and river are dealt with no further action', () => {
    const s = play(setup({ stacks: [10000, 10000] }), 'a', 'c');
    expect(s.status).toBe('complete');
    expect(s.board).toHaveLength(5);
    expect(s.actions.map((a) => a.street)).toEqual(['preflop', 'preflop']);
  });

  it('all-in on the flop: turn and river are dealt with no further action', () => {
    const s = play(setup({ stacks: [10000, 10000] }), 'c', 'x', 'a', 'c');
    expect(s.status).toBe('complete');
    expect(s.board).toHaveLength(5);
    expect(s.actions.filter((a) => a.street === 'turn' || a.street === 'river')).toEqual([]);
  });

  it('one player all-in and one with chips left, no bet to face: board runs out with no action', () => {
    const s = play(setup({ stacks: [10000, 400] }), 'r400', 'c');
    expect(s.status).toBe('complete');
    expect(s.board).toHaveLength(5);
    expect(s.actions).toHaveLength(2);
  });
});

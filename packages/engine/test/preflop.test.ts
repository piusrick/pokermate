import { describe, expect, it } from 'vitest';
import { legalActions } from '../src/index';
import { finalStacks, play, setup } from './helpers';

const six = () => setup({ stacks: [10000, 10000, 10000, 10000, 10000, 10000], button: 0 });

describe('preflop (Blinds and order of action, rule 3)', () => {
  it('preflop: first to act is the seat left of the big blind', () => {
    const s = six();
    expect(s.sbSeat).toBe(1);
    expect(s.bbSeat).toBe(2);
    expect(s.toAct).toBe(3);
  });

  it('preflop: three-handed, the button acts first', () => {
    expect(setup({ stacks: [10000, 10000, 10000], button: 0 }).toAct).toBe(0);
  });

  it('preflop: big blind gets the option to raise when the pot is limped', () => {
    const s = play(six(), 'c', 'c', 'c', 'c', 'c');
    expect(s.street).toBe('preflop');
    expect(s.toAct).toBe(2);
    const legal = legalActions(s)!;
    expect(legal.canCheck).toBe(true);
    expect(legal.raise).toEqual({ min: 200, max: 10000 });
  });

  it('preflop: big blind may check the option and the round ends', () => {
    const s = play(six(), 'c', 'c', 'c', 'c', 'c', 'x');
    expect(s.street).toBe('flop');
    expect(s.board).toHaveLength(3);
  });

  it('preflop: big blind facing a raise has no free check', () => {
    const s = play(six(), 'r300', 'f', 'f', 'f', 'f');
    expect(s.toAct).toBe(2);
    const legal = legalActions(s)!;
    expect(legal.canCheck).toBe(false);
    expect(legal.call).toEqual({ amount: 200 });
  });

  it('preflop: everyone folds to the big blind, who wins without a showdown', () => {
    const s = play(six(), 'f', 'f', 'f', 'f', 'f');
    expect(s.status).toBe('complete');
    expect(s.result!.showdown).toBeNull();
    expect(finalStacks(s)[2]).toBe(10050);
    expect(finalStacks(s)[1]).toBe(9950);
  });
});

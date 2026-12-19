import { describe, expect, it } from 'vitest';
import { applyAction, legalActions, playerView, timeoutAction } from '../src/index';
import { expectError, play, setup } from './helpers';

const six = () => setup({ stacks: [10000, 10000, 10000, 10000, 10000, 10000] });

describe('engine contract', () => {
  it('legalActions lists exactly the legal actions with minimum and maximum amounts', () => {
    expect(legalActions(six())).toEqual({
      seat: 3,
      toCall: 100,
      canCheck: false,
      call: { amount: 100 },
      bet: null,
      raise: { min: 200, max: 10000 },
      allIn: { to: 10000 },
    });
    const flop = play(six(), 'c', 'c', 'c', 'c', 'c', 'x');
    expect(legalActions(flop)).toEqual({
      seat: 1,
      toCall: 0,
      canCheck: true,
      call: null,
      bet: { min: 100, max: 9900 },
      raise: null,
      allIn: { to: 9900 },
    });
  });

  it('acting out of turn is rejected with a typed error', () => {
    expectError(six(), { type: 'fold' }, 'OUT_OF_TURN', 4);
    expect(applyAction(six(), { type: 'fold' }, 3).ok).toBe(true);
  });

  it('any action after the hand has ended is rejected', () => {
    const done = play(six(), 'f', 'f', 'f', 'f', 'f');
    expect(legalActions(done)).toBeNull();
    expectError(done, { type: 'check' }, 'HAND_COMPLETE');
  });

  it('wrong action types and call amounts are rejected', () => {
    expectError(six(), { type: 'check' }, 'ILLEGAL_ACTION');
    expectError(six(), { type: 'bet', amount: 300 }, 'ILLEGAL_ACTION');
    expectError(six(), { type: 'call', amount: 50 }, 'INVALID_AMOUNT');
    expectError(six(), { type: 'raise', to: 20000 }, 'ABOVE_STACK');
    expectError(six(), { type: 'allIn', to: 500 }, 'INVALID_AMOUNT');
    const flop = play(six(), 'c', 'c', 'c', 'c', 'c', 'x');
    expectError(flop, { type: 'call', amount: 0 }, 'ILLEGAL_ACTION');
    expectError(flop, { type: 'raise', to: 300 }, 'ILLEGAL_ACTION');
    expectError(flop, { type: 'bet', amount: 20000 }, 'ABOVE_STACK');
  });

  it('applyAction never changes the state it was given', () => {
    const s = six();
    const before = structuredClone(s);
    applyAction(s, { type: 'raise', to: 300 });
    applyAction(s, { type: 'fold' });
    expect(s).toEqual(before);
  });
});

describe('support for room rules (Private room table rules, rules 4 and 6)', () => {
  it('a timeout action resolves to check when checking is legal, otherwise fold', () => {
    expect(timeoutAction(six())).toEqual({ type: 'fold' });
    const flop = play(six(), 'c', 'c', 'c', 'c', 'c', 'x');
    expect(timeoutAction(flop)).toEqual({ type: 'check' });
  });

  it("playerView for a seat contains only that seat's hole cards before showdown", () => {
    const s = six();
    const view = playerView(s, 3);
    expect(view.seat).toBe(3);
    for (const p of view.players) {
      if (p.seat === 3) expect(p.holeCards).toEqual(s.players.find((x) => x.seat === 3)!.hole);
      else expect(p.holeCards).toBeNull();
    }
    expect(view.legal).toEqual(legalActions(s));
    expect(playerView(s, 4).legal).toBeNull();
    expect(JSON.stringify(view)).not.toContain(s.players.find((x) => x.seat === 4)!.hole[0]);
    expect(view).not.toHaveProperty('deck');
  });

  it('after showdown, playerView shows only the cards that were shown', () => {
    const s = play(
      setup({
        stacks: [10000, 10000, 10000],
        holes: { 0: '2c7d', 1: 'AsAh', 2: 'KsKh' },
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
    // River checks through: seat 1 shows first and wins; seats 2 and 0 muck.
    const view = playerView(s, 2);
    expect(view.players.find((p) => p.seat === 1)!.holeCards).toEqual(['As', 'Ah']);
    expect(view.players.find((p) => p.seat === 2)!.holeCards).toEqual(['Ks', 'Kh']);
    expect(view.players.find((p) => p.seat === 0)!.holeCards).toBeNull();
  });
});

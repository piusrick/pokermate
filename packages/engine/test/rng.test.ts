import { describe, expect, it, vi } from 'vitest';
import { createHand, generateSeed, handHistory, secureRng, seededRng } from '../src/index';
import { makeConfig, play } from './helpers';

const SEED = '0123456789abcdef0011223344556677';

function take(rng: { nextUint32(): number }, n: number): number[] {
  return Array.from({ length: n }, () => rng.nextUint32());
}

describe('random sources (Cards and dealing, rule 2)', () => {
  it('seeded RNG gives the same sequence for the same seed', () => {
    expect(take(seededRng(SEED), 20)).toEqual(take(seededRng(SEED), 20));
  });

  it('seeded RNG gives different sequences for different seeds', () => {
    expect(take(seededRng(SEED), 20)).not.toEqual(
      take(seededRng('ffeeddccbbaa99887766554433221100'), 20),
    );
  });

  it('seeded RNG matches an independent reference implementation of xoshiro128**', () => {
    // Expected values computed with a separate Python implementation of the
    // published xoshiro128** algorithm (Blackman and Vigna).
    expect(take(seededRng('00000001000000020000000300000004'), 6)).toEqual([
      11520, 0, 5927040, 70819200, 2031721883, 1637235492,
    ]);
    expect(take(seededRng(SEED), 6)).toEqual([
      2576975000, 2172744317, 3938314663, 2857347315, 438817211, 329692235,
    ]);
  });

  it('seeded RNG rejects malformed or all-zero seeds', () => {
    expect(() => seededRng('xyz')).toThrow();
    expect(() => seededRng('0'.repeat(32))).toThrow();
  });

  it('secure RNG draws from crypto.getRandomValues', () => {
    const spy = vi.spyOn(globalThis.crypto, 'getRandomValues');
    const rng = secureRng();
    rng.nextUint32();
    expect(spy).toHaveBeenCalled();
    spy.mockRestore();
  });

  it('bot hand without a seed gets a fresh seed from the secure source, and the seed is stored in the history', () => {
    const spy = vi.spyOn(globalThis.crypto, 'getRandomValues');
    const seed = generateSeed();
    expect(spy).toHaveBeenCalled();
    spy.mockRestore();
    expect(seed).toMatch(/^[0-9a-f]{32}$/);
    expect(generateSeed()).not.toBe(seed);

    const config = makeConfig({ stacks: [10000, 10000] });
    const hand = play(createHand(config, { seed }), 'f');
    expect(hand.seed).toBe(seed);
    expect(handHistory(hand).seed).toBe(seed);
  });

  it('room hands shuffled straight from the secure source store no seed', () => {
    const config = makeConfig({ stacks: [10000, 10000] });
    const hand = createHand(config, { rng: secureRng() });
    expect(hand.seed).toBe('');
  });

  it('replaying a stored seed reproduces the same hole cards and board', () => {
    const config = makeConfig({ stacks: [10000, 10000, 10000] });
    const run = () =>
      play(
        createHand(config, { seed: SEED }),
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
    const a = handHistory(run());
    const b = handHistory(run());
    expect(a.holeCards).toEqual(b.holeCards);
    expect(a.board).toEqual(b.board);
    expect(a.board).toHaveLength(5);
  });
});

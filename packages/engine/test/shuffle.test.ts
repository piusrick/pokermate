import { describe, expect, it } from 'vitest';
import { createDeck, randomInt, shuffle, type Rng } from '../src/index';
import { seededRng } from '../src/index';

/** An RNG that replays a fixed list of uint32 values. */
function scripted(values: number[]): Rng {
  let i = 0;
  return {
    nextUint32() {
      const v = values[i++];
      if (v === undefined) throw new Error('script exhausted');
      return v;
    },
  };
}

describe('shuffle (Cards and dealing, rule 1)', () => {
  it('shuffle returns a permutation of the input with no card lost or duplicated', () => {
    const deck = createDeck();
    const shuffled = shuffle(deck, seededRng('0123456789abcdef0011223344556677'));
    expect(shuffled).toHaveLength(52);
    expect([...shuffled].sort()).toEqual([...deck].sort());
    expect(shuffled).not.toEqual(deck);
    expect(deck).toEqual(createDeck()); // input untouched
  });

  it('shuffle follows Fisher–Yates: matches a hand-worked order for a scripted RNG', () => {
    // Fisher–Yates from the end: i = 3, 2, 1; j = randomInt(i + 1).
    // Script gives j = 0 (swap 3<->0), j = 2 (no-op), j = 0 (swap 1<->0).
    // [a,b,c,d] -> [d,b,c,a] -> [d,b,c,a] -> [b,d,c,a]
    expect(shuffle(['a', 'b', 'c', 'd'], scripted([0, 2, 0]))).toEqual(['b', 'd', 'c', 'a']);
  });

  it('randomInt uses rejection sampling, so there is no modulo bias', () => {
    // For n = 3, 2^32 % 3 = 1, so the single value 2^32 - 1 must be rejected.
    const rng = scripted([0xffffffff, 4]);
    expect(randomInt(rng, 3)).toBe(1); // 0xffffffff rejected, then 4 % 3 = 1
    expect(() => randomInt(scripted([1]), 0)).toThrow();
    expect(randomInt(scripted([123]), 1)).toBe(0);
  });
});

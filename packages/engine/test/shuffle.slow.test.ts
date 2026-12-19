import { describe, expect, it } from 'vitest';
import { createDeck, seededRng, shuffle } from '../src/index';

describe('shuffle uniformity (slow)', () => {
  it('shuffle puts every card in every position with equal frequency over 100,000 shuffles (chi-square)', () => {
    const runs = 100_000;
    const deck = createDeck();
    const counts = Array.from({ length: 52 }, () => new Array<number>(52).fill(0));
    const rng = seededRng('a1b2c3d4e5f60718293a4b5c6d7e8f90');
    for (let r = 0; r < runs; r++) {
      const s = shuffle(deck, rng);
      for (let pos = 0; pos < 52; pos++) {
        const card = deck.indexOf(s[pos]!);
        counts[card]![pos]!++;
      }
    }
    const expected = runs / 52;
    let chi = 0;
    for (const row of counts) for (const c of row) chi += (c - expected) ** 2 / expected;
    // 52 x 52 table: (51 x 51) = 2601 degrees of freedom. Mean 2601, sd ~ 72.
    // Accept within about 5 standard deviations.
    expect(chi).toBeGreaterThan(2601 - 360);
    expect(chi).toBeLessThan(2601 + 360);
  });
});

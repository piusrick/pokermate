import { describe, expect, it } from 'vitest';
import { createDeck, evaluateCards, parseCards, seededRng } from '@pokermate/engine';
import type { Card } from '@pokermate/shared';
import { exactEquity, monteCarloEquity, type Combo } from '../src/index';

const combo = (s: string) => parseCards(s) as Combo;

/** A second, independent brute force: card strings, nested loops, no shared helpers. */
function bruteForce(a: Combo, b: Combo): { win: number; tie: number; boards: number } {
  const used = new Set<Card>([...a, ...b]);
  const deck = createDeck().filter((c) => !used.has(c));
  let win = 0;
  let tie = 0;
  let boards = 0;
  const n = deck.length;
  for (let i = 0; i < n; i++)
    for (let j = i + 1; j < n; j++)
      for (let k = j + 1; k < n; k++)
        for (let l = k + 1; l < n; l++)
          for (let m = l + 1; m < n; m++) {
            const board = [deck[i]!, deck[j]!, deck[k]!, deck[l]!, deck[m]!];
            const sa = evaluateCards([...a, ...board]);
            const sb = evaluateCards([...b, ...board]);
            if (sa > sb) win++;
            else if (sa === sb) tie++;
            boards++;
          }
  return { win, tie, boards };
}

describe('equity (slow)', () => {
  it('exact preflop AA vs KK covers all 1,712,304 boards and matches a second, independent brute-force count', () => {
    const a = combo('AsAh');
    const b = combo('KsKh');
    const exact = exactEquity([a, b]);
    expect(exact.samples).toBe(1712304);
    const bf = bruteForce(a, b);
    expect(bf.boards).toBe(1712304);
    expect(exact.equity[0]).toBeCloseTo((bf.win + bf.tie / 2) / bf.boards, 12);
  });

  it('Monte Carlo equity at 200,000 trials lands within 0.5 percentage points of the exact figure for a fixed list of matchups', () => {
    const matchups: [string, string, string][] = [
      ['AsAh', 'KsKh', ''],
      ['AsKs', '7c7d', ''],
      ['JhTh', 'AcKd', 'Qh 9c 2h'],
      ['8s8d', 'AhQc', 'Ad 8c 3s Qh'],
    ];
    const rng = seededRng('44444444444444444444444444444444');
    for (const [h, v, board] of matchups) {
      const b = parseCards(board);
      const exact = exactEquity([combo(h), combo(v)], b).equity[0]!;
      const mc = monteCarloEquity({
        hero: combo(h),
        villains: [[combo(v)]],
        board: b,
        trials: 200_000,
        rng,
      }).equity[0]!;
      expect(Math.abs(mc - exact)).toBeLessThan(0.005);
    }
  });
});

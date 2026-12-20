import { describe, expect, it } from 'vitest';
import { parseCards, seededRng } from '@pokermate/engine';
import { classCombos, handClasses, sampleCalc, type CalcPlayer, type Combo } from '../src/index';

describe('equity calculator speed', () => {
  it('100,000 trials, hand vs range, finish in under 1 second (slow test)', () => {
    const hero: CalcPlayer = { combos: [{ combo: parseCards('AsKs') as Combo, weight: 1 }] };
    // A wide range: the top 30 or so classes by the grid order is enough for timing.
    const villain: CalcPlayer = {
      combos: handClasses()
        .slice(0, 60)
        .flatMap((c) => classCombos(c))
        .map((c) => ({ combo: c, weight: 1 })),
    };
    const rng = seededRng('0'.repeat(31) + '1');
    sampleCalc({ players: [hero, villain], board: [], dead: [] }, 5_000, rng); // warm up
    const start = performance.now();
    const t = sampleCalc({ players: [hero, villain], board: [], dead: [] }, 100_000, rng);
    const ms = performance.now() - start;
    console.log(`100,000 trials: ${ms.toFixed(0)} ms`);
    expect(t.samples).toBe(100_000);
    expect(ms).toBeLessThan(1000);
  }, 60_000);
});

import { describe, expect, it } from 'vitest';
import { evaluate, seededRng, shuffle } from '../src/index';

// Target (docs/SPEC.md): at least 1,000,000 seven-card evaluations per second in desktop Chrome.
// Measured here in Node and reported, not gated, because CI machines vary (see docs/DECISIONS.md).
describe('evaluator speed (reported)', () => {
  it('evaluator handles at least 1,000,000 seven-card evaluations per second (reported)', () => {
    const rng = seededRng('0f1e2d3c4b5a69788796a5b4c3d2e1f0');
    const deck = Array.from({ length: 52 }, (_, i) => i);
    const hands = Array.from({ length: 20_000 }, () => shuffle(deck, rng).slice(0, 7));
    for (const h of hands) evaluate(h); // warm up
    const rounds = 100;
    const start = performance.now();
    let sink = 0;
    for (let r = 0; r < rounds; r++) for (const h of hands) sink ^= evaluate(h);
    const seconds = (performance.now() - start) / 1000;
    const perSecond = Math.round((rounds * hands.length) / seconds);
    console.log(
      `Evaluator: ${perSecond.toLocaleString('en-AU')} seven-card evaluations per second`,
    );
    expect(sink).toBeTypeOf('number');
    expect(perSecond).toBeGreaterThan(0);
  });
});

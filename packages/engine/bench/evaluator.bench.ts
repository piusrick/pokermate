import { bench } from 'vitest';
import { evaluate, seededRng, shuffle } from '../src/index';

// Target (docs/SPEC.md): at least 1,000,000 seven-card evaluations per second.
const rng = seededRng('0f1e2d3c4b5a69788796a5b4c3d2e1f0');
const deck = Array.from({ length: 52 }, (_, i) => i);
const hands = Array.from({ length: 10_000 }, () => shuffle(deck, rng).slice(0, 7));

bench('evaluate 10,000 random seven-card hands', () => {
  for (const h of hands) evaluate(h);
});

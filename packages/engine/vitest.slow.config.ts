import { defineConfig } from 'vitest/config';

// Slow checks: full Hold'em enumeration, 100,000 random-hand property tests,
// shuffle uniformity. Run with `pnpm test:slow`; CI runs them in their own job.
export default defineConfig({
  test: {
    name: 'engine-slow',
    root: import.meta.dirname,
    environment: 'node',
    include: ['test/**/*.slow.test.ts'],
    testTimeout: 15 * 60 * 1000,
  },
});

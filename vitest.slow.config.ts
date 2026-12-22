import { defineConfig } from 'vitest/config';

// Slow checks across packages: full Hold'em enumeration, 100,000 random-hand property tests,
// shuffle uniformity, exact and Monte Carlo equity, bot VPIP/PFR calibration, the 1,000-hand room simulation. Run with `pnpm test:slow`; CI runs them in their own job.
export default defineConfig({
  test: {
    name: 'slow',
    root: import.meta.dirname,
    environment: 'node',
    include: ['packages/*/test/**/*.slow.test.ts', 'apps/*/test/**/*.slow.test.ts'],
    testTimeout: 15 * 60 * 1000,
  },
});

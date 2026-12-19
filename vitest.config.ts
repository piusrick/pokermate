import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    projects: ['apps/*', 'packages/*'],
    coverage: {
      provider: 'v8',
      include: ['apps/*/src/**', 'packages/*/src/**'],
      exclude: ['**/*.test.*', 'packages/engine/bench/**'],
      thresholds: {
        // Engine coverage gate (docs/SPEC.md, M1 done-when).
        'packages/engine/src/**': { lines: 90, branches: 90 },
      },
    },
  },
});

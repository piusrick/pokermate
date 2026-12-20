import { defineProject } from 'vitest/config';

export default defineProject({
  test: {
    name: 'stats',
    environment: 'node',
    include: ['test/**/*.test.ts'],
    exclude: ['test/**/*.slow.test.ts'],
  },
});

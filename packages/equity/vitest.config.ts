import { defineProject } from 'vitest/config';

export default defineProject({
  test: {
    name: 'equity',
    environment: 'node',
    include: ['test/**/*.test.ts'],
    exclude: ['test/**/*.slow.test.ts'],
  },
});

import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/api/**/*.test.ts'],
    env: { NODE_ENV: 'test' },
    // One test database: run the files one after the other.
    fileParallelism: false,
    testTimeout: 30000,
    hookTimeout: 30000,
  },
});

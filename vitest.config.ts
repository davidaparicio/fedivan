import { defineConfig } from 'vitest/config';

// Integration tests start the built server, so `npm test` builds first.
export default defineConfig({
  test: {
    include: ['tests/unit/**/*.test.ts', 'tests/integration/**/*.test.ts'],
    testTimeout: 20_000
  }
});

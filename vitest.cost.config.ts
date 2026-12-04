import { defineConfig } from 'vitest/config';

/**
 * The cost tests (`*.cost.test.ts`): work measured in yardsticks (packages/core/test/cost.ts). A yardstick allows
 * for a slow machine but not for a busy one, so these run after every other test, one file at a time, with
 * nothing beside them: `npm test` runs them as its second pass, or `npm run test:cost` alone.
 */
export default defineConfig({
  test: {
    include: ['packages/*/test/**/*.cost.test.ts'],
    testTimeout: 300_000,
    hookTimeout: 300_000,
    fileParallelism: false,
    // Each cost test prints what it measured, in seconds and yardsticks, passing or not.
    silent: false,
    reporters: ['verbose'],
  },
});

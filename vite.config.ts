import { defaultExclude, defineConfig } from 'vitest/config';

const SLOW = 'tests/**/*.slow.test.ts';

// `npm test` skips the slow suites; `npm run test:slow` (mode "slow") runs only them.
export default defineConfig(({ mode }) => ({
  test: {
    include: mode === 'slow' ? [SLOW] : ['tests/**/*.test.ts'],
    exclude: mode === 'slow' ? defaultExclude : [...defaultExclude, SLOW],
    environment: 'node',
  },
}));

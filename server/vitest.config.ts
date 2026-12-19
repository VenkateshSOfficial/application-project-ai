import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    alias: { '@shop/shared': fileURLToPath(new URL('../shared/src/index.ts', import.meta.url)) },
  },
  test: {
    include: ['test/**/*.test.ts'],
    environment: 'node',
    // DB-backed suites share one database, so files run one after another.
    fileParallelism: false,
    globalSetup: ['./test/setup/globalSetup.ts'],
    testTimeout: 20000,
    hookTimeout: 30000,
  },
});

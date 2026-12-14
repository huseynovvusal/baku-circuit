import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

/** Config for the headless race probe in this folder; the normal test run does not pick it up. */
export default defineConfig({
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('../../src', import.meta.url)),
      '@assets': fileURLToPath(new URL('../../assets', import.meta.url)),
    },
  },
  test: {
    include: ['tools/ai/**/*.test.ts'],
    root: fileURLToPath(new URL('../..', import.meta.url)),
  },
});

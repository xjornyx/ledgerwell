import { defineConfig } from 'vitest/config';

// Security tests run against a local Supabase (`npx supabase start`), not in the browser.
export default defineConfig({
  test: { include: ['security/**/*.test.ts'], environment: 'node', testTimeout: 30_000, hookTimeout: 60_000, fileParallelism: false },
});

import { defineConfig } from 'vitest/config'

/**
 * Integration tests against the LOCAL Supabase stack only (Docker): `npm run db:start` first.
 * They never touch a cloud project: the setup refuses any non-local API URL.
 */
export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/integration/**/*.integration.test.js'],
    globalSetup: ['./src/integration/globalSetup.js'],
    testTimeout: 60_000,
    hookTimeout: 60_000,
    fileParallelism: false,
  },
})

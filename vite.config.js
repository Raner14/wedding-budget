import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.js'],
    include: ['src/**/*.test.{js,jsx}'],
    exclude: ['src/integration/**', 'node_modules/**'],
    restoreMocks: true,
    // UI tests render the whole app in jsdom; a loaded machine (e.g. local Supabase in Docker) can exceed 5s.
    testTimeout: 20_000,
  },
})

import { defineConfig, devices } from '@playwright/test'

/** Non-destructive smoke tests against the LIVE site, in a fresh test browser (no real user data). */
export default defineConfig({
  testDir: '.',
  timeout: 60_000,
  workers: 1,
  reporter: [['list']],
  use: { baseURL: process.env.SMOKE_URL ?? 'https://wedding-budget-sigma.vercel.app', locale: 'he-IL' },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'] } },
    { name: 'mobile', use: { ...devices['Pixel 7'] } },
  ],
})

import { expect, test, webkit, devices } from '@playwright/test'
import { expectNoHorizontalOverflow } from './helpers.js'

/** PWA phase 1: installable to the home screen; no service worker, no caching. */
test.describe('home-screen installation (no service worker)', () => {
  test('manifest and icons are served with the right types and sizes', async ({ page, request }) => {
    const res = await request.get('/manifest.webmanifest')
    expect(res.ok()).toBe(true)
    expect(res.headers()['content-type']).toMatch(/application\/(manifest\+)?json/)
    const manifest = await res.json()
    expect(manifest).toMatchObject({ display: 'standalone', start_url: '/', scope: '/', lang: 'he', dir: 'rtl' })

    await page.goto('/welcome')
    for (const src of [...manifest.icons.map((i) => i.src), '/apple-touch-icon.png']) {
      const icon = await request.get(src)
      expect(icon.ok(), src).toBe(true)
      expect(icon.headers()['content-type'], src).toMatch(/^image\//)
    }
    const sizes = await page.evaluate(async (icons) => Promise.all(icons.map(async ({ src }) => {
      const img = new Image()
      img.src = src
      await img.decode()
      return { src, size: `${img.naturalWidth}x${img.naturalHeight}` }
    })), [...manifest.icons.filter((i) => i.type === 'image/png'), { src: '/apple-touch-icon.png' }])
    expect(sizes).toEqual([
      { src: '/icons/icon-192.png', size: '192x192' },
      { src: '/icons/icon-512.png', size: '512x512' },
      { src: '/icons/icon-maskable-512.png', size: '512x512' },
      { src: '/apple-touch-icon.png', size: '180x180' },
    ])
  })

  test('Chromium reports the site installable, and no service worker is registered', async ({ page, browserName }) => {
    test.skip(browserName !== 'chromium', 'installability is reported by Chromium only')
    await page.goto('/budget')
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    const cdp = await page.context().newCDPSession(page)
    const { installabilityErrors } = await cdp.send('Page.getInstallabilityErrors')
    expect(installabilityErrors).toEqual([])
    const { url, errors } = await cdp.send('Page.getAppManifest')
    expect(url).toMatch(/\/manifest\.webmanifest$/)
    expect(errors).toEqual([])
    expect(await page.evaluate(async () => (await navigator.serviceWorker.getRegistrations()).length)).toBe(0)
    expect(await page.evaluate(() => navigator.serviceWorker.controller)).toBeNull()
  })

  test('install help opens from the footer, fits the screen, and leaves guest data untouched', async ({ page }, testInfo) => {
    await page.goto('/budget')
    await page.getByLabel('כמה אורחים מזמינים?').fill('260')
    await page.waitForFunction(() => Object.values(localStorage).some((v) => v.includes('260')))
    const before = await page.evaluate(() => JSON.stringify(Object.entries(localStorage).sort()))
    await expect(page.getByRole('dialog')).toHaveCount(0) // nothing pops up by itself

    await page.locator('.site-footer').getByRole('button', { name: 'הוספה למסך הבית' }).click()
    const dialog = page.getByRole('dialog', { name: 'הוספה למסך הבית' })
    await expect(dialog).toBeVisible()
    await expect(dialog).toContainText('שומרת נתונים בנפרד מ־Safari')
    await expect(dialog).toContainText('בקשו את הקישור מ־Safari')
    await expectNoHorizontalOverflow(page, expect)
    await page.screenshot({ path: testInfo.outputPath('install-dialog.png'), fullPage: false })
    await page.keyboard.press('Escape')
    await expect(dialog).toHaveCount(0)

    await page.reload()
    expect(await page.evaluate(() => JSON.stringify(Object.entries(localStorage).sort()))).toBe(before)
    await expect(page.getByLabel('כמה אורחים מזמינים?')).toHaveValue('260')
  })

  test('iPhone (WebKit, rendering only): Apple icon linked, install help readable, no overflow', async ({ baseURL }, testInfo) => {
    test.skip(testInfo.project.name !== 'mobile', 'one run is enough')
    let browser
    try {
      browser = await webkit.launch()
    } catch {
      test.skip(true, 'WebKit is not installed (npx playwright install webkit)')
    }
    try {
      const context = await browser.newContext({ ...devices['iPhone 13'], baseURL, locale: 'he-IL' })
      const page = await context.newPage()
      await page.goto('/welcome')
      await expect(page.locator('link[rel="apple-touch-icon"]')).toHaveAttribute('href', '/apple-touch-icon.png')
      await page.locator('.site-footer').getByRole('button', { name: 'הוספה למסך הבית' }).click()
      await expect(page.getByRole('dialog')).toContainText('כפתור השיתוף')
      await expectNoHorizontalOverflow(page, expect)
      await page.screenshot({ path: testInfo.outputPath('install-dialog-iphone.png') })

      // Inside the home-screen app (navigator.standalone), the reset page explains the Safari/PKCE limit.
      const app = await context.newPage()
      await app.addInitScript(() => Object.defineProperty(navigator, 'standalone', { value: true }))
      await app.goto('/reset-password')
      await expect(app.getByTestId('ios-app-reset-note')).toContainText('בקשו את הקישור משם')
      await expectNoHorizontalOverflow(app, expect)
      await app.screenshot({ path: testInfo.outputPath('reset-iphone-app.png') })
      await page.goto('/reset-password') // a normal Safari tab: no note
      await expect(page.getByRole('button', { name: 'שליחת קישור' })).toBeVisible()
      await expect(page.getByTestId('ios-app-reset-note')).toHaveCount(0)
    } finally {
      await browser?.close()
    }
  })
})

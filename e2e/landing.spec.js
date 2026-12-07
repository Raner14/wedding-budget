import { expect, test } from '@playwright/test'
import { expectNoHorizontalOverflow } from './helpers.js'

const LANDING_H1 = 'החתונה שלכם, הכל במקום אחד'

test.describe('public landing page', () => {
  test('new visitors see the landing page with both entry options above the fold — RTL, no overflow', async ({ page }, testInfo) => {
    const problems = []
    page.on('console', (m) => { if (m.type() === 'error') problems.push(m.text()) })
    page.on('pageerror', (e) => problems.push(e.message))
    await page.goto('/')
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl')
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(LANDING_H1)
    await expect(page).toHaveTitle('מתחתנים בראש שקט · החתונה שלכם, הכל במקום אחד')

    const main = page.getByRole('main')
    const guest = main.getByRole('link', { name: 'שימוש ללא חשבון' }).first()
    await expect(guest).toBeInViewport()
    const signup = main.getByRole('link', { name: /הרשמה \/ התחברות/ }).first()
    if (await signup.count()) {
      await expect(signup).toBeInViewport()
      expect((await signup.boundingBox()).height).toBeGreaterThanOrEqual(44) // touch-friendly
    }
    expect((await guest.boundingBox()).height).toBeGreaterThanOrEqual(44)
    await expect(page.getByText('בלי חשבון, הנתונים נשמרים רק בדפדפן הזה', { exact: false })).toBeVisible()

    // The artwork loads, keeps its box and is not a personal photo.
    const art = page.getByTestId('brand-illustration').locator('img')
    await expect(art).toHaveJSProperty('complete', true)
    expect(await art.evaluate((img) => img.naturalWidth)).toBeGreaterThan(0)
    expect(await art.getAttribute('src')).not.toMatch(/\/images\/couple-/)

    await expectNoHorizontalOverflow(page, expect)
    await page.screenshot({ path: testInfo.outputPath('landing-top.png') })
    await page.screenshot({ path: testInfo.outputPath('landing-full.png'), fullPage: true })
    expect(problems).toEqual([])
  })

  test('guest entry: straight into the calculator, and "/" remembers it after a refresh', async ({ page }) => {
    await page.goto('/')
    await page.getByRole('main').getByRole('link', { name: 'שימוש ללא חשבון' }).first().click()
    await expect(page).toHaveURL(/\/budget$/)
    await page.getByLabel('כמה אורחים מזמינים?').fill('240')

    await page.reload()
    await expect(page).toHaveURL(/\/budget$/)
    await expect(page.getByLabel('כמה אורחים מזמינים?')).toHaveValue('240')

    await page.goto('/')
    await expect(page).toHaveURL(/\/budget$/)
    await expect(page.getByLabel('כמה אורחים מזמינים?')).toHaveValue('240')

    // Returning users can still open the landing page on purpose.
    await page.getByRole('link', { name: 'על מתחתנים בראש שקט' }).click()
    await expect(page).toHaveURL(/\/welcome$/)
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(LANDING_H1)
    await page.reload()
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(LANDING_H1)
  })

  test('a returning guest from the previous version (data only, no marker) goes straight to the calculator', async ({ page }) => {
    await page.goto('/welcome')
    const budget = { version: 3, event: { invitedGuests: '320', attendanceRate: '82', mealPrice: '365', minimumMeals: '260', averageGift: '520' }, expenses: [] }
    await page.evaluate((b) => { localStorage.clear(); localStorage.setItem('wedding-budget:v3', JSON.stringify(b)) }, budget)
    await page.goto('/')
    await expect(page).toHaveURL(/\/budget$/)
    await expect(page.getByLabel('כמה אורחים מזמינים?')).toHaveValue('320')
    expect(JSON.parse(await page.evaluate(() => localStorage.getItem('wedding-budget:v3')))).toEqual(budget)
  })

  test('sign-up entry opens the existing sign-up form', async ({ page }) => {
    await page.goto('/')
    const signup = page.getByRole('main').getByRole('link', { name: /הרשמה \/ התחברות/ }).first()
    test.skip(!(await signup.count()), 'accounts are disabled in this build')
    await signup.click()
    await expect(page).toHaveURL(/\/signup$/)
    await expect(page.getByLabel('אימייל')).toBeVisible()
  })

  test('social preview metadata and image are served; old personal photo URLs are not images', async ({ page, request }) => {
    await page.goto('/')
    const og = (p) => page.locator(`meta[property="${p}"]`).getAttribute('content')
    expect(await og('og:image')).toMatch(/^https:\/\/.+\/og-image\.jpg$/)
    expect(await og('og:title')).toContain('מתחתנים בראש שקט')
    expect(await page.locator('meta[name="twitter:card"]').getAttribute('content')).toBe('summary_large_image')

    const image = await request.get('/og-image.jpg')
    expect(image.ok()).toBe(true)
    expect(image.headers()['content-type']).toContain('image/jpeg')

    const old = await request.get('/images/couple-1280.jpg')
    expect(old.headers()['content-type'] ?? '').not.toContain('image/')
  })
})

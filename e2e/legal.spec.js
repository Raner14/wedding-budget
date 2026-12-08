import { expect, test } from '@playwright/test'
import { expectNoHorizontalOverflow } from './helpers.js'

test.describe('legal pages and privacy notices', () => {
  for (const [path, title] of [['/privacy', 'מדיניות הפרטיות'], ['/terms', 'תנאי השימוש']]) {
    test(`${path} renders in Hebrew RTL without horizontal overflow`, async ({ page }, testInfo) => {
      const problems = []
      page.on('console', (m) => { if (m.type() === 'error') problems.push(m.text()) })
      page.on('pageerror', (e) => problems.push(e.message))
      await page.goto(path)
      await expect(page.locator('html')).toHaveAttribute('dir', 'rtl')
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(title)
      await expect(page.getByRole('link', { name: 'weddingbudget23@gmail.com' }).first()).toBeVisible()
      await expectNoHorizontalOverflow(page, expect)
      await page.screenshot({ path: testInfo.outputPath(`${path.slice(1)}-full.png`), fullPage: true })
      expect(problems).toEqual([])
    })
  }

  test('footer links reach both pages from the calculator', async ({ page }) => {
    await page.goto('/budget')
    const footer = page.locator('.site-footer')
    await footer.getByRole('link', { name: 'מדיניות הפרטיות' }).click()
    await expect(page).toHaveURL(/\/privacy$/)
    await page.goBack()
    await page.locator('.site-footer').getByRole('link', { name: 'תנאי השימוש' }).click()
    await expect(page).toHaveURL(/\/terms$/)
  })

  test('the sign-up form shows the privacy notice before the submit button', async ({ page }, testInfo) => {
    await page.goto('/signup')
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    test.skip((await page.getByRole('heading', { level: 1 }).textContent()) !== 'יצירת חשבון לזוג', 'accounts are disabled in this build')
    const notice = page.getByRole('complementary', { name: 'מה עושים עם הפרטים' })
    await expect(notice).toBeVisible()
    await expect(notice.getByRole('link', { name: 'מדיניות הפרטיות' })).toHaveAttribute('href', '/privacy')
    await expectNoHorizontalOverflow(page, expect)
    await notice.scrollIntoViewIfNeeded()
    await page.screenshot({ path: testInfo.outputPath('signup-notice.png'), fullPage: true })
  })
})

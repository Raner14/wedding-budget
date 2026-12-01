import { expect, test } from '@playwright/test'
import { expectNoHorizontalOverflow } from './helpers.js'

test.describe('guest mode', () => {
  test('calculator, precise sliders and persistence — RTL, no overflow', async ({ page }) => {
    await page.goto('/')
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl')
    await expect(page.getByRole('link', { name: 'כניסה לחשבון' })).toBeVisible()
    await expectNoHorizontalOverflow(page, expect)

    await page.getByLabel('כמה אורחים מזמינים?').fill('300')
    await page.getByLabel('מחיר למנה (₪)').fill('350')
    await page.getByLabel('מינימום מנות מובטח').fill('250')
    await page.getByLabel('מתנה ממוצעת לאורח מגיע (₪)').fill('505')

    const mealInput = page.getByLabel('מחיר מנה בתרחיש (₪)')
    await expect(mealInput).toHaveValue('350')
    await mealInput.fill('385')
    await expect(page.getByTestId('scenario-meal-compare')).toContainText('(+10%)')
    await expect(page.getByLabel('המנה מתייקרת?')).toHaveValue('385')

    // Keyboard on the slider: one arrow press = ₪1 (the range input is LTR).
    await page.getByLabel('המנה מתייקרת?').focus()
    await page.keyboard.press('ArrowRight')
    await expect(mealInput).toHaveValue('386')
    await page.getByRole('button', { name: 'איפוס תרחיש' }).click()
    await expect(mealInput).toHaveValue('350')

    const rate = page.getByLabel('פחות אורחים מגיעים?')
    await rate.focus()
    await page.keyboard.press('ArrowLeft')
    await expect(page.getByLabel('אחוז הגעה בתרחיש (%)')).toHaveValue('84')
    await expectNoHorizontalOverflow(page, expect)

    await page.reload()
    await expect(page.getByLabel('כמה אורחים מזמינים?')).toHaveValue('300')
  })

  test('tasks work without an account', async ({ page }) => {
    await page.goto('/tasks')
    await page.getByLabel(/משימה חדשה|מה צריך לעשות/).first().fill('לבחור צלם')
    await page.keyboard.press('Enter')
    await expect(page.getByText('לבחור צלם')).toBeVisible()
    await page.reload()
    await expect(page.getByText('לבחור צלם')).toBeVisible()
    await expectNoHorizontalOverflow(page, expect)
  })

  test('account pages fit small screens', async ({ page }) => {
    for (const path of ['/login', '/signup', '/reset-password']) {
      await page.goto(path)
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
      await expectNoHorizontalOverflow(page, expect)
    }
  })
})

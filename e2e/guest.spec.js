import { expect, test } from '@playwright/test'
import { expectNoHorizontalOverflow } from './helpers.js'

test.describe('guest mode', () => {
  test('calculator, precise sliders and persistence — RTL, no overflow', async ({ page }) => {
    await page.goto('/budget')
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

  test('payments: vendor and venue, summary, overpayment warning, persistence — RTL, no overflow', async ({ page }) => {
    const problems = []
    page.on('console', (m) => { if (m.type() === 'error') problems.push(m.text()) })
    page.on('pageerror', (e) => problems.push(e.message))
    await page.goto('/budget')
    await page.getByLabel('כמה אורחים מזמינים?').fill('200')
    await page.getByLabel('אחוז הגעה צפוי (%)').fill('100')
    await page.getByLabel('מחיר למנה (₪)').fill('350') // venue 70,000
    await page.getByLabel('מתנה ממוצעת לאורח מגיע (₪)').fill('500')
    await page.getByRole('textbox', { name: 'סכום עבור צלם (₪)' }).fill('13000')
    // Gifts 200 × 500 = 100,000 − costs (70,000 + 13,000) = +17,000 (wait for the count-up animation).
    await expect(page.getByTestId('balance')).toContainText('17,000')

    // Keyboard: the payment field follows the cost field.
    await page.getByRole('textbox', { name: 'סכום עבור צלם (₪)' }).focus()
    await page.keyboard.press('Tab')
    await expect(page.getByLabel('שולם עד כה עבור צלם (₪)')).toBeFocused()
    await page.keyboard.type('3000')
    await expect(page.getByText('נותר לשלם', { exact: false }).first()).toBeVisible()

    await page.getByLabel('שולם לאולם עד כה (₪)').fill('20000')
    const summary = page.getByRole('region', { name: 'מצב התשלומים' })
    await expect(summary.getByTestId('payments-total')).toContainText('83,000')
    await expect(summary.getByTestId('payments-paid')).toContainText('23,000')
    await expect(summary.getByTestId('payments-remaining')).toContainText('60,000')
    await expect(page.getByTestId('balance')).toContainText('17,000') // payments are not expenses

    // A new payment above the cost is refused with a Hebrew message.
    await page.getByLabel('שולם עד כה עבור צלם (₪)').fill('15000')
    await expect(page.getByText('הסכום ששולם לא יכול לעבור את עלות ההוצאה (13,000 ₪)')).toBeVisible()
    await page.getByLabel('שולם עד כה עבור צלם (₪)').fill('3000')

    // Fewer guests: the recorded venue payment stays, with an explicit overpayment warning.
    await page.getByLabel('כמה אורחים מזמינים?').fill('50') // venue 17,500
    await expect(page.getByLabel('שולם לאולם עד כה (₪)')).toHaveValue('20,000')
    await expect(summary.getByTestId('payments-overpaid')).toContainText('2,500')
    await expect(summary.getByText('שולם יותר מהעלות הנוכחית')).toBeVisible()
    await expectNoHorizontalOverflow(page, expect)
    await page.getByLabel('שולם לאולם עד כה (₪)').scrollIntoViewIfNeeded()
    await expectNoHorizontalOverflow(page, expect)

    await page.reload()
    await expect(page.getByLabel('שולם עד כה עבור צלם (₪)')).toHaveValue('3,000')
    await expect(page.getByLabel('שולם לאולם עד כה (₪)')).toHaveValue('20,000')
    expect(problems).toEqual([])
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

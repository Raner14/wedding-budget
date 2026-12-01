import { expect, test } from '@playwright/test'
import { expectNoHorizontalOverflow, PNG_SAMPLE, verificationLink } from './helpers.js'

const PASSWORD = 'e2e-pass123'
const SUPABASE = /127\.0\.0\.1:54321/

async function signIn(page, email) {
  await page.goto('/login')
  await page.getByLabel('אימייל').fill(email)
  await page.getByLabel('סיסמה').fill(PASSWORD)
  await page.getByRole('button', { name: 'כניסה', exact: true }).click()
}

const saveStatus = (page) => page.getByTestId('save-status').first()

test('a couple\'s full journey: sign-up with photo, verification, import, devices, conflict, offline, sign-out', async ({ browser, page }, testInfo) => {
  const email = `e2e-${testInfo.project.name}-${Date.now()}@example.test`

  // ── A guest with existing data ──
  await page.goto('/')
  await page.getByLabel('כמה אורחים מזמינים?').fill('180')
  await page.goto('/tasks')
  await page.getByLabel('משימה חדשה').fill('לבחור צלם')
  await page.keyboard.press('Enter')
  await expect(page.getByText('לבחור צלם')).toBeVisible()

  // ── Sign-up with a photo (preview at once; uploaded only after verification) ──
  await page.goto('/signup')
  await page.getByLabel('השם שלך').fill('נועה')
  await page.getByLabel('השם של בן/בת הזוג').fill('איתי')
  await page.getByLabel('אימייל').fill(email)
  await page.getByLabel('סיסמה').fill(PASSWORD)
  await page.getByLabel('בחירת תמונה של הזוג').setInputFiles({ name: 'us.png', mimeType: 'image/png', buffer: PNG_SAMPLE })
  await expect(page.getByTestId('photo-preview')).toBeVisible()
  await expectNoHorizontalOverflow(page, expect)
  await page.getByRole('button', { name: 'יצירת חשבון' }).click()
  await expect(page.getByRole('heading', { name: 'בדקו את תיבת המייל' })).toBeVisible()
  await expect(page.getByText('התמונה שבחרתם תעלה אוטומטית')).toBeVisible()

  // ── Verify the e-mail (Mailpit) → signed in ──
  await page.goto(await verificationLink(email))
  const importDialog = page.getByRole('dialog', { name: 'מצאנו נתונים בדפדפן הזה' })
  await expect(importDialog).toBeVisible({ timeout: 20_000 })
  await expect(importDialog.getByRole('radio', { name: 'להעביר את התקציב לחשבון' })).toBeChecked()
  await importDialog.getByRole('button', { name: 'המשך' }).click()
  await expect(page.getByText('הנתונים נשמרו בחשבון ונבדקו')).toBeVisible()
  await page.getByRole('button', { name: 'מעולה' }).click()

  // ── Personalized page with their own (private, signed-URL) photo ──
  await expect(page.getByRole('heading', { level: 1 })).toContainText('החתונה של נועה ואיתי')
  const photo = page.locator('img.couple-photo').first()
  await expect(photo).toBeVisible({ timeout: 20_000 })
  expect(await photo.getAttribute('src')).toContain('/storage/v1/object/sign/couple-photos/')
  await expect(page.getByLabel('כמה אורחים מזמינים?')).toHaveValue('180')
  await page.getByLabel('מחיר למנה (₪)').fill('300')
  await expect(saveStatus(page)).toContainText('נשמר בחשבון', { timeout: 15_000 })
  await expectNoHorizontalOverflow(page, expect)
  await page.screenshot({ path: testInfo.outputPath('couple-home.png'), fullPage: false })

  // ── A second device sees the same data ──
  const otherContext = await browser.newContext({ ...testInfo.project.use, baseURL: 'http://localhost:4173' })
  const other = await otherContext.newPage()
  await signIn(other, email)
  await expect(other.getByLabel('כמה אורחים מזמינים?')).toHaveValue('180', { timeout: 20_000 })
  await expect(other.getByLabel('מחיר למנה (₪)')).toHaveValue('300')
  await expect(other.getByRole('dialog')).toHaveCount(0) // nothing to import there
  await other.goto('/tasks')
  await expect(other.getByText('לבחור צלם')).toBeVisible()
  await other.goto('/')

  // ── Same field changed on both devices → the user decides ──
  await other.getByLabel('מחיר למנה (₪)').fill('320')
  await expect(saveStatus(other)).toContainText('נשמר בחשבון', { timeout: 15_000 })
  await page.getByLabel('מחיר למנה (₪)').fill('350')
  const conflict = page.getByRole('dialog', { name: 'שינויים מתנגשים בתקציב' })
  await expect(conflict).toBeVisible({ timeout: 20_000 })
  await conflict.getByRole('radio', { name: /בחשבון \(ממכשיר אחר\): 320/ }).check()
  await conflict.getByRole('button', { name: 'שמירת הבחירות' }).click()
  await expect(page.getByLabel('מחיר למנה (₪)')).toHaveValue('320')
  await expect(saveStatus(page)).toContainText('נשמר', { timeout: 15_000 })

  // ── Offline edits survive a reload and are saved when the connection returns ──
  await page.route(SUPABASE, (route) => route.abort('internetdisconnected'))
  await page.getByLabel('כמה אורחים מזמינים?').fill('190')
  await expect(saveStatus(page)).toContainText('אין חיבור', { timeout: 15_000 })
  await page.reload()
  await expect(page.getByLabel('כמה אורחים מזמינים?')).toHaveValue('190')
  await page.unroute(SUPABASE)
  await page.evaluate(() => window.dispatchEvent(new Event('online')))
  await expect(saveStatus(page)).toContainText('נשמר בחשבון', { timeout: 40_000 })
  await other.reload()
  await expect(other.getByLabel('כמה אורחים מזמינים?')).toHaveValue('190', { timeout: 20_000 })

  // ── Sign out: the browser's own (guest) data is shown again ──
  await page.getByRole('button', { name: /החשבון שלנו/ }).click()
  await page.getByRole('menuitem', { name: 'יציאה' }).click()
  await expect(page.getByRole('link', { name: 'כניסה לחשבון' })).toBeVisible({ timeout: 15_000 })
  await expect(page.getByLabel('כמה אורחים מזמינים?')).toHaveValue('180')
  await expect(page.getByRole('heading', { level: 1 })).toContainText('מתחתנים')
  await otherContext.close()
})

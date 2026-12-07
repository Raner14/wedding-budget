import { expect, test } from '@playwright/test'

const PROJECT = 'https://iwezphvpvtctmgdlccdu.supabase.co'
const REAL_BUDGET = {
  version: 3,
  event: { invitedGuests: '320', attendanceRate: '82', mealPrice: '365', minimumMeals: '260', averageGift: '520', reserveAvailable: '20', reserveGuests: '12', reserveMealPrice: '240', reserveGift: '' },
  expenses: [{ id: 'dj', name: 'די-ג׳יי', amount: '7,500' }, { id: 'photographer', name: 'צלם', amount: '11,000' }, { id: 'e-1', name: 'שמלת כלה', amount: '9,800' }],
  familyGifts: { enabled: true, items: [{ id: 'f-1', label: 'הורי הכלה', amount: '20,000' }] },
  notices: { prepaidReserve: null },
}
const REAL_TASKS = { version: 1, tasks: [{ id: 't-1', title: 'לסגור אולם', done: true }, { id: 't-2', title: 'טעימות', done: false }] }

/** Collects console errors and CSP violations from the very first script. */
async function watch(page) {
  const problems = []
  page.on('console', (m) => { if (m.type() === 'error') problems.push(`console: ${m.text()}`) })
  page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`))
  await page.addInitScript(() => {
    document.addEventListener('securitypolicyviolation', (e) => console.error(`CSP violation: ${e.violatedDirective} ${e.blockedURI}`))
  })
  return problems
}

const noOverflow = async (page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1)

test('security headers: CSP limited to the production Supabase project', async ({ request }) => {
  const res = await request.get('/')
  const csp = res.headers()['content-security-policy']
  expect(csp).toContain(`connect-src 'self' ${PROJECT}`)
  expect(csp).toContain(`img-src 'self' data: blob: ${PROJECT}`)
  expect(csp).not.toContain('*.supabase.co')
  expect(res.headers()['x-frame-options']).toBe('DENY')
})

test('public landing page: both entry options, artwork, social preview — no personal photo', async ({ page, request }) => {
  const problems = await watch(page)
  await page.goto('/')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('החתונה שלכם, הכל במקום אחד')
  const main = page.getByRole('main')
  await expect(main.getByRole('link', { name: /הרשמה \/ התחברות/ }).first()).toBeInViewport()
  await expect(main.getByRole('link', { name: 'שימוש ללא חשבון' }).first()).toBeInViewport()
  const art = page.getByTestId('brand-illustration').locator('img')
  expect(await art.evaluate((img) => img.complete && img.naturalWidth > 0)).toBe(true)
  await noOverflow(page)

  const ogImage = await page.locator('meta[property="og:image"]').getAttribute('content')
  expect(ogImage).toMatch(/^https:\/\/.+\/og-image\.jpg$/)
  const image = await request.get(ogImage)
  expect(image.headers()['content-type']).toContain('image/jpeg')
  // The personal photos are gone: their old URLs no longer serve an image.
  for (const old of ['/images/couple-1280.jpg', '/images/couple-640.webp']) {
    expect((await request.get(old)).headers()['content-type'] ?? '').not.toContain('image/')
  }
  await main.getByRole('link', { name: 'שימוש ללא חשבון' }).first().click()
  await expect(page).toHaveURL(/\/budget$/)
  await expect(page.getByLabel('כמה אורחים מזמינים?')).toBeVisible()
  expect(problems).toEqual([])
})

test('an existing guest budget and tasks from the previous version load unchanged', async ({ page }) => {
  const problems = await watch(page)
  await page.goto('/')
  // Fresh storage, exactly as a returning user has it: only the previous version's keys.
  await page.evaluate(([b, t]) => {
    localStorage.clear()
    localStorage.setItem('wedding-budget:v3', JSON.stringify(b))
    localStorage.setItem('wedding-budget:tasks:v1', JSON.stringify(t))
  }, [REAL_BUDGET, REAL_TASKS])
  await page.reload()
  await expect(page.getByLabel('כמה אורחים מזמינים?')).toHaveValue('320')
  await expect(page.getByLabel('מחיר למנה (₪)')).toHaveValue('365')
  await expect(page.getByTestId('balance')).toContainText('35,670') // same balance as the previous version
  const stored = await page.evaluate(() => [localStorage.getItem('wedding-budget:v3'), localStorage.getItem('wedding-budget:tasks:v1')])
  expect(JSON.parse(stored[0])).toEqual(REAL_BUDGET)
  expect(JSON.parse(stored[1])).toEqual(REAL_TASKS)
  // Guests never contact the backend.
  const supabaseCalls = []
  page.on('request', (r) => { if (r.url().startsWith(PROJECT)) supabaseCalls.push(r.url()) })
  await page.getByLabel('כמה אורחים מזמינים?').fill('321')
  await page.goto('/tasks')
  await expect(page.getByText('לסגור אולם')).toBeVisible()
  await expect(page.getByText('טעימות')).toBeVisible()
  expect(supabaseCalls).toEqual([])
  expect(problems).toEqual([])
})

test('payments: an older budget starts at 0; vendor and venue payments, totals, overpayment, reload', async ({ page }) => {
  const problems = await watch(page)
  await page.goto('/')
  await page.evaluate((b) => { localStorage.clear(); localStorage.setItem('wedding-budget:v3', JSON.stringify(b)) }, REAL_BUDGET)
  await page.reload()
  const summary = page.getByRole('region', { name: 'מצב התשלומים' })
  // The previous version's budget: same balance, nothing paid, the whole cost (126,810) still to pay.
  await expect(page.getByTestId('balance')).toContainText('35,670')
  await expect(summary.getByTestId('payments-total')).toContainText('126,810')
  await expect(summary.getByTestId('payments-paid')).toContainText('0')
  await expect(summary.getByTestId('payments-remaining')).toContainText('126,810')
  await expect(page.getByLabel('שולם לאולם עד כה (₪)')).toHaveValue('')

  await page.getByLabel('שולם עד כה עבור צלם (₪)').fill('3000')
  await page.getByLabel('שולם לאולם עד כה (₪)').fill('20000')
  await page.getByLabel('שולם לאולם עד כה (₪)').blur()
  await expect(summary.getByTestId('payments-paid')).toContainText('23,000')
  await expect(summary.getByTestId('payments-remaining')).toContainText('103,810')
  await expect(summary.getByTestId('payments-total')).toContainText('126,810')
  await expect(page.getByTestId('balance')).toContainText('35,670') // payments are not expenses
  await page.getByLabel('שולם עד כה עבור צלם (₪)').fill('99999')
  await expect(page.getByText('הסכום ששולם לא יכול לעבור את עלות ההוצאה (11,000 ₪)')).toBeVisible()
  await page.getByLabel('שולם עד כה עבור צלם (₪)').blur()
  await expect(page.getByLabel('שולם עד כה עבור צלם (₪)')).toHaveValue('3,000')

  await page.reload()
  await expect(page.getByLabel('שולם עד כה עבור צלם (₪)')).toHaveValue('3,000')
  await expect(page.getByLabel('שולם לאולם עד כה (₪)')).toHaveValue('20,000')
  const keys = await page.evaluate(() => [localStorage.getItem('wedding-budget:v3'), localStorage.getItem('wedding-budget:v4')])
  expect(JSON.parse(keys[0])).toEqual(REAL_BUDGET) // the previous version's key is never written
  expect(JSON.parse(keys[1])).toMatchObject({ version: 4, payments: { venuePaid: '20,000' } })

  // A much cheaper meal → venue cost (260 × 10 + 12 × 240 = 5,480) below the recorded payment: kept, with a warning.
  await page.getByLabel('מחיר למנה (₪)').fill('10')
  await expect(page.getByLabel('שולם לאולם עד כה (₪)')).toHaveValue('20,000')
  await expect(summary.getByTestId('payments-overpaid')).toBeVisible()
  await expect(summary.getByText('שולם יותר מהעלות הנוכחית')).toBeVisible()
  await noOverflow(page)
  expect(problems).toEqual([])
})

test('legacy v1 data is migrated and the v1 key kept', async ({ page }) => {
  await page.goto('/')
  const v1 = JSON.stringify({ version: 1, event: { invitedGuests: '200', attendanceRate: '80', mealPrice: '300', minimumMeals: '', reserveMeals: '', reserveMealPrice: '', averageGift: '400' }, expenses: [] })
  await page.evaluate((v) => { localStorage.clear(); localStorage.setItem('wedding-budget:v1', v) }, v1)
  await page.reload()
  await expect(page.getByLabel('כמה אורחים מזמינים?')).toHaveValue('200')
  expect(await page.evaluate(() => localStorage.getItem('wedding-budget:v1'))).toBe(v1)
})

test('guest calculator, precise sliders, tasks — RTL and mobile layout', async ({ page }) => {
  const problems = await watch(page)
  await page.goto('/budget')
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl')
  await page.getByLabel('כמה אורחים מזמינים?').fill('300')
  await page.getByLabel('מחיר למנה (₪)').fill('350')
  await page.getByLabel('מינימום מנות מובטח').fill('250')
  await page.getByLabel('מתנה ממוצעת לאורח מגיע (₪)').fill('505')
  await page.getByLabel('דיג׳יי', { exact: false }).first().isVisible().catch(() => {})
  const meal = page.getByLabel('מחיר מנה בתרחיש (₪)')
  await meal.fill('351')
  await expect(page.getByLabel('המנה מתייקרת?')).toHaveValue('351')
  await page.getByLabel('המנה מתייקרת?').focus()
  await page.keyboard.press('ArrowRight')
  await expect(meal).toHaveValue('352')
  await page.getByRole('button', { name: 'איפוס תרחיש' }).click()
  await expect(meal).toHaveValue('350')
  await noOverflow(page)
  await page.goto('/tasks')
  await page.getByLabel('משימה חדשה').fill('בדיקת עשן')
  await page.keyboard.press('Enter')
  await expect(page.getByText('בדיקת עשן')).toBeVisible()
  await noOverflow(page)
  expect(problems).toEqual([])
})

/**
 * Sign-up confirmation screen on the live site WITHOUT creating an account: the sign-up request
 * is answered inside the test browser (never sent to Supabase), so no user or e-mail is created.
 */
async function fillSignup(page, email) {
  await page.goto('/signup')
  await page.getByLabel('השם שלך').fill('בדיקה')
  await page.getByLabel('השם של בן/בת הזוג').fill('עשן')
  await page.getByLabel('אימייל').fill(email)
  await page.getByLabel('סיסמה').fill('smoke-test-123')
}

test('sign-up needing verification shows the e-mail message with a prominent spam tip (request mocked)', async ({ page }) => {
  const problems = await watch(page)
  const email = 'smoke-signup@example.test'
  await page.route(`${PROJECT}/auth/v1/signup**`, (route) => route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify({ id: '00000000-0000-4000-8000-000000000000', aud: 'authenticated', role: 'authenticated', email, user_metadata: {}, app_metadata: {}, identities: [], created_at: new Date().toISOString() }),
  }))
  await fillSignup(page, email)
  await page.getByRole('button', { name: 'יצירת חשבון' }).click()
  const heading = page.getByRole('heading', { level: 1, name: /נשאר רק לאמת את כתובת המייל!/ })
  await expect(heading).toBeVisible()
  await expect(heading).toBeFocused()
  await expect(page.getByText('שלחנו אליכם הודעת אימות למייל שהזנתם. כדי להפעיל את החשבון, היכנסו למייל ולחצו על קישור האימות.')).toBeVisible()
  await expect(page.getByText(email)).toBeVisible()
  const tip = page.getByRole('complementary', { name: 'לא מצאתם את המייל?' })
  await expect(tip).toBeVisible()
  await expect(tip).toContainText('כדאי לבדוק גם בתיקיית הספאם או בדואר הזבל — לפעמים ההודעה מגיעה לשם.')
  await expect(page.getByText(/לאחר אישור המייל תוכלו להתחבר לחשבון ולהתחיל לתכנן את החתונה שלכם/)).toBeVisible()
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl')
  await noOverflow(page)
  await page.waitForTimeout(1000)
  await expect(heading).toBeVisible() // stays until the user navigates away
  expect(problems).toEqual([])
})

test('a failed sign-up shows the error, not the verification message (request mocked)', async ({ page }) => {
  const problems = await watch(page)
  await page.route(`${PROJECT}/auth/v1/signup**`, (route) => route.fulfill({
    status: 429, contentType: 'application/json',
    body: JSON.stringify({ code: 429, error_code: 'over_email_send_rate_limit', msg: 'email rate limit exceeded' }),
  }))
  await fillSignup(page, 'smoke-fail@example.test')
  await page.getByRole('button', { name: 'יצירת חשבון' }).click()
  await expect(page.getByRole('alert')).toBeVisible()
  await expect(page.getByRole('heading', { name: /נשאר רק לאמת/ })).toHaveCount(0)
  await expect(page.getByRole('heading', { level: 1, name: 'יצירת חשבון לזוג' })).toBeVisible()
  await expect(page.getByLabel('אימייל')).toHaveValue('smoke-fail@example.test')
  expect(problems.filter((p) => !/status of 429/.test(p))).toEqual([])
})

test('account pages load, reach Supabase through the CSP, and never reveal accounts', async ({ page }) => {
  const problems = await watch(page)
  await page.goto('/login')
  await page.getByLabel('אימייל').fill(`no-such-user-${Date.now()}@example.test`)
  await page.getByLabel('סיסמה').fill('wrong-pass1')
  await page.getByRole('button', { name: 'כניסה', exact: true }).click()
  await expect(page.getByRole('alert')).toHaveText('האימייל או הסיסמה לא נכונים.')
  for (const path of ['/signup', '/reset-password']) {
    await page.goto(path)
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    await noOverflow(page)
  }
  await page.goto('/update-password')
  await expect(page.getByRole('heading', { name: 'הקישור לא תקין' })).toBeVisible()
  await page.goto('/auth/callback?error=access_denied&error_description=expired')
  await expect(page.getByRole('heading', { name: 'הקישור לא תקין' })).toBeVisible()
  // The only expected console error: the 400 of the failed sign-in.
  expect(problems.filter((p) => !/status of 400/.test(p))).toEqual([])
})

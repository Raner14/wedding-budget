import { describe, expect, it, vi } from 'vitest'
import { act, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderApp } from './test/renderApp.jsx'
import { createFakeRuntime } from './test/fakeRuntime.js'
import { normalize, SAMPLES, seedBudgetCurrent } from './test/helpers.js'
import { BUDGET_STORAGE_KEY } from './lib/budgetStorage.js'
import { TASKS_STORAGE_KEY } from './lib/taskStorage.js'
import { accountCacheKey } from './data/syncEngine.js'
import { emptyDoc } from './data/docs.js'

const SAVE_WAIT = { timeout: 6000 }
const EMAIL = 'couple@example.test'
const PASSWORD = 'secret123'

function setup({ signedIn = false, ...user } = {}) {
  const runtime = createFakeRuntime()
  const account = runtime.addUser({ email: EMAIL, password: PASSWORD, ...user })
  if (signedIn) runtime.signInDirectly(EMAIL)
  return { runtime, account, wid: account.wedding.id }
}

async function login(user, email = EMAIL, password = PASSWORD) {
  await user.type(await screen.findByLabelText('אימייל'), email)
  await user.type(screen.getByLabelText('סיסמה'), password)
  await user.click(screen.getByRole('button', { name: 'כניסה' }))
}

const withEvent = (patch) => ({ ...emptyDoc('budget'), event: { ...emptyDoc('budget').event, ...patch } })

describe('Accounts disabled (default)', () => {
  it('shows no account UI and no account routes — the site is guest-only as before', () => {
    renderApp('/login')
    expect(screen.queryByRole('link', { name: /כניסה/ })).toBeNull()
    expect(screen.getByRole('heading', { level: 1 }).textContent).toContain('הדף')
  })
})

describe('Guest mode with accounts enabled', () => {
  it('works without signing in and saves only to this browser', async () => {
    const user = userEvent.setup()
    const { runtime } = setup()
    renderApp('/budget', { runtime })
    expect(screen.getByRole('link', { name: 'כניסה לחשבון' })).toBeTruthy()
    await user.type(screen.getByLabelText('כמה אורחים מזמינים?'), '120')
    expect(JSON.parse(localStorage.getItem(BUDGET_STORAGE_KEY)).event.invitedGuests).toBe('120')
    expect(runtime.cloud.calls.save).toBe(0)
    expect(screen.getByText(/הנתונים נשמרים רק בדפדפן שלכם/)).toBeTruthy()
  })
})

describe('Sign in, personalization and cloud saving', () => {
  it('signs in and shows the couple\'s personalized page', async () => {
    const user = userEvent.setup()
    const { runtime } = setup()
    renderApp('/login', { runtime })
    await login(user)
    await waitFor(() => expect(normalize(screen.getByRole('heading', { level: 1 }).textContent)).toContain('החתונה של רן ועדי'))
    expect(await screen.findByText(/הנתונים נשמרים בחשבון שלכם/)).toBeTruthy()
    expect(screen.getByRole('button', { name: /החשבון שלנו: רן ועדי/ })).toBeTruthy()
    expect(screen.getByRole('link', { name: 'הוסיפו את התמונה שלכם' })).toBeTruthy()
  })

  it('shows one message for wrong credentials (no account enumeration)', async () => {
    const user = userEvent.setup()
    const { runtime } = setup()
    renderApp('/login', { runtime })
    await login(user, EMAIL, 'wrong-password1')
    expect((await screen.findByRole('alert')).textContent).toBe('האימייל או הסיסמה לא נכונים.')
  })

  it('explains an unconfirmed e-mail and offers to resend', async () => {
    const user = userEvent.setup()
    const { runtime } = setup({ confirmed: false })
    renderApp('/login', { runtime })
    await login(user)
    expect((await screen.findByRole('alert')).textContent).toContain('לאשר את כתובת האימייל')
    await user.click(screen.getByRole('button', { name: 'שליחה חוזרת של מייל האימות' }))
    expect(await screen.findByText('שלחנו שוב את מייל האימות.')).toBeTruthy()
  })

  it('saves calculator edits to the account (debounced) and not to guest storage', async () => {
    const user = userEvent.setup()
    const { runtime, wid } = setup({ signedIn: true })
    renderApp('/budget', { runtime })
    const invited = await screen.findByLabelText('כמה אורחים מזמינים?')
    await user.type(invited, '250')
    await waitFor(() => expect(runtime.cloud.row(wid, 'budget').data?.event.invitedGuests).toBe('250'), SAVE_WAIT)
    expect(localStorage.getItem(BUDGET_STORAGE_KEY)).toBeNull()
    await waitFor(() => expect(screen.getByTestId('save-status').textContent).toContain('נשמר בחשבון'))
  })

  it('loads the account\'s data on a new device', async () => {
    const { runtime, wid } = setup({ signedIn: true })
    runtime.cloud.write(wid, 'budget', withEvent({ invitedGuests: '321' }))
    runtime.cloud.write(wid, 'tasks', { version: 1, tasks: [{ id: 't1', title: 'לסגור אולם', done: false }] })
    renderApp('/tasks', { runtime })
    expect(await screen.findByText('לסגור אולם')).toBeTruthy()
  })

  it('keeps edits made offline and saves them when the connection returns', async () => {
    const user = userEvent.setup()
    const { runtime, wid } = setup({ signedIn: true })
    renderApp('/budget', { runtime })
    const invited = await screen.findByLabelText('כמה אורחים מזמינים?')
    runtime.setOffline(true)
    await user.type(invited, '99')
    await waitFor(() => expect(screen.getByTestId('save-status').textContent).toContain('אין חיבור'), SAVE_WAIT)
    expect(JSON.parse(localStorage.getItem(accountCacheKey('user-1', 'budget'))).dirty).toBe(true)
    runtime.setOffline(false)
    window.dispatchEvent(new Event('online'))
    await waitFor(() => expect(runtime.cloud.row(wid, 'budget').data?.event.invitedGuests).toBe('99'), SAVE_WAIT)
  })
})

describe('Guest data → account (opt-in import)', () => {
  it('offers to import into an empty account; the browser copy stays untouched', async () => {
    const user = userEvent.setup()
    seedBudgetCurrent(SAMPLES.profit)
    localStorage.setItem(TASKS_STORAGE_KEY, JSON.stringify({ version: 1, tasks: [{ id: 'g1', title: 'צלם', done: false }] }))
    const guestBudgetBefore = localStorage.getItem(BUDGET_STORAGE_KEY)
    const guestTasksBefore = localStorage.getItem(TASKS_STORAGE_KEY)
    const { runtime, wid } = setup()
    renderApp('/login', { runtime })
    await login(user)

    const dialog = await screen.findByRole('dialog', { name: 'מצאנו נתונים בדפדפן הזה' })
    expect(within(dialog).getByRole('radio', { name: 'להעביר את התקציב לחשבון' }).checked).toBe(true)
    await user.click(within(dialog).getByRole('button', { name: 'המשך' }))
    expect(await screen.findByText(/הנתונים נשמרו בחשבון ונבדקו/)).toBeTruthy()

    expect(runtime.cloud.row(wid, 'budget').data.event.invitedGuests).toBe('300')
    expect(runtime.cloud.row(wid, 'tasks').data.tasks.map((t) => t.title)).toEqual(['צלם'])
    expect(localStorage.getItem(BUDGET_STORAGE_KEY)).toBe(guestBudgetBefore)
    expect(localStorage.getItem(TASKS_STORAGE_KEY)).toBe(guestTasksBefore)
    await user.click(screen.getByRole('button', { name: 'מעולה' }))
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('never overwrites existing account data by default; tasks are merged', async () => {
    const user = userEvent.setup()
    seedBudgetCurrent(SAMPLES.profit)
    localStorage.setItem(TASKS_STORAGE_KEY, JSON.stringify({ version: 1, tasks: [{ id: 'g1', title: 'צלם', done: false }, { id: 'g2', title: 'אולם', done: false }] }))
    const { runtime, wid } = setup()
    const cloudBudget = withEvent({ invitedGuests: '150' })
    runtime.cloud.write(wid, 'budget', cloudBudget)
    runtime.cloud.write(wid, 'tasks', { version: 1, tasks: [{ id: 'c1', title: 'אולם', done: true }] })
    renderApp('/login', { runtime })
    await login(user)

    const dialog = await screen.findByRole('dialog', { name: 'מצאנו נתונים בדפדפן הזה' })
    expect(within(dialog).getByRole('radio', { name: 'להשאיר את התקציב שבחשבון (מומלץ)' }).checked).toBe(true)
    expect(within(dialog).getByRole('radio', { name: /לאחד/ }).checked).toBe(true)
    await user.click(within(dialog).getByRole('button', { name: 'המשך' }))
    await screen.findByText(/הנתונים נשמרו בחשבון ונבדקו/)
    expect(runtime.cloud.row(wid, 'budget').data).toEqual(cloudBudget)
    expect(runtime.cloud.row(wid, 'tasks').data.tasks.map((t) => t.title)).toEqual(['אולם', 'צלם'])
  })

  it('"replace" keeps the previous account version as a server backup', async () => {
    const user = userEvent.setup()
    seedBudgetCurrent(SAMPLES.profit)
    const { runtime, wid } = setup()
    const cloudBudget = withEvent({ invitedGuests: '150' })
    runtime.cloud.write(wid, 'budget', cloudBudget)
    renderApp('/login', { runtime })
    await login(user)
    const dialog = await screen.findByRole('dialog', { name: 'מצאנו נתונים בדפדפן הזה' })
    await user.click(within(dialog).getByRole('radio', { name: /להחליף בתקציב מהדפדפן/ }))
    await user.click(within(dialog).getByRole('button', { name: 'המשך' }))
    await screen.findByText(/הנתונים נשמרו בחשבון ונבדקו/)
    expect(runtime.cloud.row(wid, 'budget').data.event.invitedGuests).toBe('300')
    expect(runtime.cloud.row(wid, 'budget').backup).toEqual(cloudBudget)
  })

  it('"do not import" is remembered for this account', async () => {
    const user = userEvent.setup()
    seedBudgetCurrent(SAMPLES.profit)
    const { runtime, wid } = setup()
    renderApp('/login', { runtime })
    await login(user)
    const dialog = await screen.findByRole('dialog', { name: 'מצאנו נתונים בדפדפן הזה' })
    await user.click(within(dialog).getByRole('button', { name: 'לא להעביר כלום' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(runtime.cloud.row(wid, 'budget').data).toBeNull()
    expect(localStorage.getItem('wedding-budget:account:user-1:import-handled')).not.toBeNull()
  })
})

describe('Sign out', () => {
  it('saves, signs out, shows the browser\'s own data again and clears the account cache', async () => {
    const user = userEvent.setup()
    seedBudgetCurrent({ event: { invitedGuests: '77' } })
    const { runtime, wid } = setup({ signedIn: true })
    localStorage.setItem('wedding-budget:account:user-1:import-handled', '{"at":1}')
    runtime.cloud.write(wid, 'budget', withEvent({ invitedGuests: '500' }))
    renderApp('/budget', { runtime })
    expect((await screen.findByLabelText('כמה אורחים מזמינים?')).value).toBe('500')
    await user.click(screen.getByRole('button', { name: /החשבון שלנו/ }))
    await user.click(screen.getByRole('menuitem', { name: 'יציאה' }))
    await waitFor(() => expect(screen.getByLabelText('כמה אורחים מזמינים?').value).toBe('77'))
    expect(localStorage.getItem(accountCacheKey('user-1', 'budget'))).toBeNull()
    expect(screen.getByRole('link', { name: 'כניסה לחשבון' })).toBeTruthy()
  })

  it('never discards unsaved changes: they stay on the device and are saved at the next sign-in', async () => {
    const user = userEvent.setup()
    const { runtime, wid } = setup({ signedIn: true })
    const view = renderApp('/budget', { runtime })
    const invited = await screen.findByLabelText('כמה אורחים מזמינים?')
    runtime.setOffline(true)
    await user.type(invited, '42')
    await user.click(screen.getByRole('button', { name: /החשבון שלנו/ }))
    await user.click(screen.getByRole('menuitem', { name: 'יציאה' }))
    const dialog = await screen.findByRole('dialog', { name: 'יש שינויים שעוד לא נשמרו בחשבון' }, SAVE_WAIT)
    await user.click(within(dialog).getByRole('button', { name: 'לצאת ולשמור את השינויים במכשיר הזה' }))
    await screen.findByRole('link', { name: 'כניסה לחשבון' })
    expect(JSON.parse(localStorage.getItem(accountCacheKey('user-1', 'budget'))).doc.event.invitedGuests).toBe('42')
    expect(runtime.cloud.row(wid, 'budget').data).toBeNull()

    view.unmount()
    runtime.setOffline(false)
    runtime.signInDirectly(EMAIL)
    renderApp('/budget', { runtime })
    expect((await screen.findByLabelText('כמה אורחים מזמינים?')).value).toBe('42')
    await waitFor(() => expect(runtime.cloud.row(wid, 'budget').data?.event.invitedGuests).toBe('42'), SAVE_WAIT)
  })

  it('another account on the same device never sees the first account\'s data', async () => {
    const { runtime } = setup()
    localStorage.setItem(accountCacheKey('user-1', 'budget'), JSON.stringify({ v: 1, doc: withEvent({ invitedGuests: '111' }), base: null, revision: 0, dirty: true }))
    runtime.addUser({ email: 'other@example.test', partner1: 'דנה', partner2: 'יואב' })
    runtime.signInDirectly('other@example.test')
    renderApp('/budget', { runtime })
    expect((await screen.findByLabelText('כמה אורחים מזמינים?')).value).toBe('')
    expect(normalize(screen.getByRole('heading', { level: 1 }).textContent)).toContain('דנה ויואב')
  })
})

describe('Conflicts between devices', () => {
  it('asks the user instead of choosing a winner, then saves the choice', async () => {
    const user = userEvent.setup()
    const { runtime, wid } = setup({ signedIn: true })
    runtime.cloud.write(wid, 'budget', withEvent({ mealPrice: '300' }))
    renderApp('/budget', { runtime })
    const meal = await screen.findByLabelText('מחיר למנה (₪)')
    runtime.cloud.write(wid, 'budget', withEvent({ mealPrice: '320' })) // the other phone
    await user.clear(meal)
    await user.type(meal, '350')

    const dialog = await screen.findByRole('dialog', { name: 'שינויים מתנגשים בתקציב' }, SAVE_WAIT)
    expect(runtime.cloud.row(wid, 'budget').data.event.mealPrice).toBe('320')
    expect(within(dialog).getByRole('heading', { name: 'מחיר למנה' })).toBeTruthy()
    expect(within(dialog).getByRole('button', { name: 'שמירת הבחירות' }).disabled).toBe(true)
    await user.click(within(dialog).getByRole('radio', { name: /בחשבון \(ממכשיר אחר\): 320/ }))
    await user.click(within(dialog).getByRole('button', { name: 'שמירת הבחירות' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(screen.getByLabelText('מחיר למנה (₪)').value).toBe('320')
    await waitFor(() => expect(screen.getByTestId('save-status').textContent).toContain('נשמר'), SAVE_WAIT)
  })
})

describe('Backup and restore (JSON)', () => {
  it('previews a backup file, asks for confirmation, restores, and can undo', async () => {
    const user = userEvent.setup()
    seedBudgetCurrent({ event: { invitedGuests: '10' } })
    renderApp('/budget')
    await user.click(screen.getByRole('button', { name: 'גיבוי ושחזור' }))
    const dialog = await screen.findByRole('dialog', { name: 'גיבוי ושחזור' })
    const backup = { format: 'wedding-budget-backup', version: 1, exportedAt: '2026-11-01T10:00:00.000Z', budget: withEvent({ invitedGuests: '200' }), tasks: { version: 1, tasks: [{ id: 'x', title: 'הזמנות', done: true }] } }
    const file = new File([JSON.stringify(backup)], 'backup.json', { type: 'application/json' })
    await user.upload(within(dialog).getByLabelText('בחירת קובץ גיבוי'), file)
    const preview = await within(dialog).findByTestId('backup-preview')
    expect(preview.textContent).toContain('200 מוזמנים')
    expect(preview.textContent).toContain('1 משימות (1 הושלמו)')
    expect(screen.getByLabelText('כמה אורחים מזמינים?').value).toBe('10') // nothing changed yet

    await user.click(within(dialog).getByRole('button', { name: 'שחזור הנתונים שסימנתי' }))
    await user.click(within(dialog).getByRole('button', { name: 'כן, לשחזר' }))
    await within(dialog).findByText(/השחזור הושלם/)
    expect(screen.getByLabelText('כמה אורחים מזמינים?').value).toBe('200')
    expect(JSON.parse(localStorage.getItem(TASKS_STORAGE_KEY)).tasks[0].title).toBe('הזמנות')

    await user.click(within(dialog).getByRole('button', { name: 'החזרת הגרסה הקודמת' }))
    await user.click(within(dialog).getByRole('button', { name: 'כן, להחזיר' }))
    await waitFor(() => expect(screen.getByLabelText('כמה אורחים מזמינים?').value).toBe('10'))
  })

  it('rejects invalid files without touching the data', async () => {
    const user = userEvent.setup()
    seedBudgetCurrent({ event: { invitedGuests: '10' } })
    renderApp('/budget')
    await user.click(screen.getByRole('button', { name: 'גיבוי ושחזור' }))
    const dialog = await screen.findByRole('dialog', { name: 'גיבוי ושחזור' })
    await user.upload(within(dialog).getByLabelText('בחירת קובץ גיבוי'), new File(['{"hello":1}'], 'x.json', { type: 'application/json' }))
    expect((await within(dialog).findByRole('alert')).textContent).toContain('לא קובץ גיבוי תקין')
    expect(screen.getByLabelText('כמה אורחים מזמינים?').value).toBe('10')
  })

  it('exports only the budget and tasks — no e-mail, ids or tokens', async () => {
    const user = userEvent.setup()
    const { runtime } = setup({ signedIn: true })
    let exported = null
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: (blob) => { exported = blob; return 'blob:x' }, revokeObjectURL: () => {} }))
    renderApp('/budget', { runtime })
    await screen.findByLabelText('כמה אורחים מזמינים?')
    await user.click(screen.getByRole('button', { name: 'גיבוי ושחזור' }))
    await user.click(await screen.findByRole('button', { name: 'הורדת קובץ גיבוי' }))
    const text = await exported.text()
    const data = JSON.parse(text)
    expect(Object.keys(data).sort()).toEqual(['budget', 'exportedAt', 'format', 'tasks', 'version'])
    expect(text).not.toContain(EMAIL)
    expect(text).not.toContain('user-1')
    expect(text).not.toContain('wedding-user-1')
    vi.unstubAllGlobals()
  })
})

describe('Sign-up', () => {
  it('validates the form and then asks to confirm the e-mail', async () => {
    const user = userEvent.setup()
    const runtime = createFakeRuntime()
    renderApp('/signup', { runtime })
    await user.click(await screen.findByRole('button', { name: 'יצירת חשבון' }))
    expect(screen.getAllByText('מה השם?')).toHaveLength(2)
    await user.type(screen.getByLabelText('השם שלך'), 'רן')
    await user.type(screen.getByLabelText('השם של בן/בת הזוג'), 'עדי')
    await user.type(screen.getByLabelText('אימייל'), 'new@example.test')
    await user.type(screen.getByLabelText('סיסמה'), 'short')
    await user.click(screen.getByRole('button', { name: 'יצירת חשבון' }))
    expect(screen.getByText('לפחות 8 תווים.')).toBeTruthy()
    await user.clear(screen.getByLabelText('סיסמה'))
    await user.type(screen.getByLabelText('סיסמה'), 'longer123')
    await user.click(screen.getByRole('button', { name: 'יצירת חשבון' }))
    expect(await screen.findByRole('heading', { name: /נשאר רק לאמת את כתובת המייל!/ })).toBeTruthy()
    expect(runtime.users.get('new@example.test')).toMatchObject({ confirmed: false, wedding: { partner1_name: 'רן', partner2_name: 'עדי' } })
  })

  async function signUp(user, email = 'new@example.test') {
    await user.type(await screen.findByLabelText('השם שלך'), 'רן')
    await user.type(screen.getByLabelText('השם של בן/בת הזוג'), 'עדי')
    await user.type(screen.getByLabelText('אימייל'), email)
    await user.type(screen.getByLabelText('סיסמה'), 'longer123')
    await user.click(screen.getByRole('button', { name: 'יצירת חשבון' }))
  }

  it('after a successful sign-up that needs verification: the full message, the address and a prominent spam tip', async () => {
    const user = userEvent.setup()
    renderApp('/signup', { runtime: createFakeRuntime() })
    await signUp(user, 'Couple.New@example.test')
    const heading = await screen.findByRole('heading', { level: 1, name: /נשאר רק לאמת את כתובת המייל!/ })
    expect(heading.textContent).toBe('נשאר רק לאמת את כתובת המייל! 💌')
    expect(document.activeElement).toBe(heading) // screen readers and phones land on the message
    expect(screen.getByText('שלחנו אליכם הודעת אימות למייל שהזנתם. כדי להפעיל את החשבון, היכנסו למייל ולחצו על קישור האימות.')).toBeTruthy()
    expect(screen.getByText('Couple.New@example.test')).toBeTruthy()
    const tip = screen.getByRole('complementary', { name: 'לא מצאתם את המייל?' })
    expect(within(tip).getByRole('heading', { level: 2, name: 'לא מצאתם את המייל?' })).toBeTruthy()
    expect(normalize(tip.querySelector('p').textContent)).toBe('כדאי לבדוק גם בתיקיית הספאם או בדואר הזבל — לפעמים ההודעה מגיעה לשם.')
    expect(screen.getByText(/לאחר אישור המייל תוכלו להתחבר לחשבון ולהתחיל לתכנן את החתונה שלכם/)).toBeTruthy()
    // The form is gone; resend and the way to sign in remain.
    expect(screen.queryByLabelText('סיסמה')).toBeNull()
    expect(screen.getByRole('button', { name: 'שליחה חוזרת' })).toBeTruthy()
    expect(screen.getByRole('link', { name: 'לכניסה' })).toBeTruthy()
  })

  it('the message stays on screen (it is not a toast) until the user navigates away', async () => {
    const user = userEvent.setup()
    renderApp('/signup', { runtime: createFakeRuntime() })
    await signUp(user)
    await screen.findByRole('heading', { name: /נשאר רק לאמת/ })
    await act(() => new Promise((r) => setTimeout(r, 1500)))
    expect(screen.getByRole('complementary', { name: 'לא מצאתם את המייל?' })).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'שליחה חוזרת' }))
    expect(await screen.findByText('שלחנו שוב.')).toBeTruthy()
    expect(screen.getByRole('heading', { name: /נשאר רק לאמת/ })).toBeTruthy()
    await user.click(screen.getByRole('link', { name: 'לכניסה' }))
    expect(await screen.findByRole('button', { name: 'כניסה' })).toBeTruthy()
    expect(screen.queryByRole('heading', { name: /נשאר רק לאמת/ })).toBeNull()
  })

  it('a failed sign-up shows the error and never the verification message', async () => {
    const user = userEvent.setup()
    const runtime = createFakeRuntime()
    runtime.setOffline(true)
    renderApp('/signup', { runtime })
    await signUp(user)
    expect(await screen.findByRole('alert')).toBeTruthy()
    expect(screen.queryByRole('heading', { name: /נשאר רק לאמת/ })).toBeNull()
    expect(screen.queryByText(/תיקיית הספאם/)).toBeNull()
    expect(screen.getByRole('heading', { level: 1, name: 'יצירת חשבון לזוג' })).toBeTruthy()
    expect(screen.getByLabelText('אימייל').value).toBe('new@example.test') // nothing the user typed is lost
    expect(runtime.users.has('new@example.test')).toBe(false)
  })

  it('invalid input shows field errors, not the verification message', async () => {
    const user = userEvent.setup()
    renderApp('/signup', { runtime: createFakeRuntime() })
    await user.click(await screen.findByRole('button', { name: 'יצירת חשבון' }))
    expect(screen.queryByRole('heading', { name: /נשאר רק לאמת/ })).toBeNull()
  })

  it('asks to choose the photo again when it cannot be restored after verification', async () => {
    const { runtime } = setup({ signedIn: true })
    localStorage.setItem('wedding-budget:pending-photo', JSON.stringify({ email: EMAIL, at: Date.now() }))
    renderApp('/budget', { runtime })
    expect(await screen.findByText(/לא הצלחנו לשחזר אותה בדפדפן הזה/)).toBeTruthy()
  })
})

describe('Account settings', () => {
  it('renames the couple and the hero follows', async () => {
    const user = userEvent.setup()
    const { runtime } = setup({ signedIn: true })
    renderApp('/account', { runtime })
    const first = await screen.findByLabelText('שם ראשון')
    await user.clear(first)
    await user.type(first, 'Ran')
    await user.click(screen.getByRole('button', { name: 'שמירת השמות' }))
    expect(await screen.findByText('נשמר.')).toBeTruthy()
    expect(normalize(screen.getByRole('heading', { level: 1 }).textContent)).toBe('Ran ועדי')
  })

  it('redirects guests to the login page', async () => {
    const runtime = createFakeRuntime()
    renderApp('/account', { runtime })
    expect(await screen.findByRole('heading', { name: 'כניסה' })).toBeTruthy()
  })
})

/**
 * Release gate: data that real users already keep in this browser must survive the accounts
 * release untouched — loaded identically, never deleted, reset or silently overwritten,
 * whatever they do with accounts.
 */
import { describe, expect, it, vi } from 'vitest'
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderApp } from './test/renderApp.jsx'
import { createFakeRuntime } from './test/fakeRuntime.js'
import { normalize, seedBudget, seedBudgetV2 } from './test/helpers.js'
import { BUDGET_STORAGE_KEY, LEGACY_BUDGET_STORAGE_KEY, PREVIOUS_BUDGET_STORAGE_KEY, V3_BUDGET_STORAGE_KEY } from './lib/budgetStorage.js'
import { normalizeBudgetDoc } from './data/docs.js'
import { TASKS_STORAGE_KEY } from './lib/taskStorage.js'

// A realistic production budget as the live site saved it before payment tracking (version 3),
// with reserves and family gifts.
const REAL_BUDGET = {
  version: 3,
  event: {
    invitedGuests: '320', attendanceRate: '82', mealPrice: '365', minimumMeals: '260', averageGift: '520',
    reserveAvailable: '20', reserveGuests: '12', reserveMealPrice: '240', reserveGift: '',
  },
  expenses: [
    { id: 'dj', name: 'די-ג׳יי', amount: '7,500' },
    { id: 'photographer', name: 'צלם', amount: '11,000' },
    { id: 'e-1', name: 'שמלת כלה', amount: '9,800' },
  ],
  familyGifts: { enabled: true, items: [{ id: 'f-1', label: 'הורי הכלה', amount: '20,000' }] },
  notices: { prepaidReserve: null },
}
const REAL_TASKS = { version: 1, tasks: [{ id: 't-1', title: 'לסגור אולם', done: true }, { id: 't-2', title: 'טעימות', done: false }] }
/** The same budget in the current format: every value identical, nothing paid yet. */
const MIGRATED_BUDGET = {
  ...REAL_BUDGET,
  version: 4,
  expenses: REAL_BUDGET.expenses.map((e) => ({ ...e, paid: '' })),
  payments: { venuePaid: '' },
}

function seedRealUser() {
  localStorage.setItem(V3_BUDGET_STORAGE_KEY, JSON.stringify(REAL_BUDGET))
  localStorage.setItem(TASKS_STORAGE_KEY, JSON.stringify(REAL_TASKS))
}
/** The guest budget as the site reads it: the v4 copy once written, otherwise the migrated v3 data. */
const guestBudget = () => normalizeBudgetDoc(JSON.parse(localStorage.getItem(BUDGET_STORAGE_KEY) ?? localStorage.getItem(V3_BUDGET_STORAGE_KEY)))
/** Older keys must stay byte-for-byte identical; the current budget must stay the same data. */
const snapshotGuestKeys = () => [
  ...[V3_BUDGET_STORAGE_KEY, PREVIOUS_BUDGET_STORAGE_KEY, LEGACY_BUDGET_STORAGE_KEY, TASKS_STORAGE_KEY].map((k) => localStorage.getItem(k)),
  guestBudget(),
]

// Balance computed by hand for REAL_BUDGET:
// base 320×82% = 262.4 → 262; meals max(262, 260) = 262 × 365 = 95,630; reserve guests 12, none in spare
// guaranteed meals → 12 × 240 = 2,880; expenses 28,300 → cost 126,810.
// gifts (262 + 12) × 520 = 142,480 + family 20,000 = 162,480 → balance +35,670.
const EXPECTED_BALANCE = '35,670'

describe('existing guest data — release gate', () => {
  for (const [name, account] of [['accounts disabled', null], ['accounts enabled', 'enabled']]) {
    it(`${name}: loads a real budget identically, same balance, keys kept`, async () => {
      seedRealUser()
      const runtime = account ? createFakeRuntime() : undefined
      renderApp('/budget', { runtime })
      expect(screen.getByLabelText('כמה אורחים מזמינים?').value).toBe('320')
      expect(screen.getByLabelText('מחיר למנה (₪)').value).toBe('365')
      expect(normalize(screen.getByTestId('balance').textContent)).toContain(EXPECTED_BALANCE)
      expect(JSON.parse(localStorage.getItem(V3_BUDGET_STORAGE_KEY))).toEqual(REAL_BUDGET)
      expect(JSON.parse(localStorage.getItem(BUDGET_STORAGE_KEY))).toEqual(MIGRATED_BUDGET)
      expect(JSON.parse(localStorage.getItem(TASKS_STORAGE_KEY))).toEqual(REAL_TASKS)
      // Payment tracking starts at 0: nothing paid, the whole cost still to pay.
      const summary = within(screen.getByRole('region', { name: 'מצב התשלומים' }))
      expect(normalize(summary.getByTestId('payments-paid').textContent)).toContain('0')
      expect(normalize(summary.getByTestId('payments-remaining').textContent)).toContain('126,810')
      if (runtime) expect(runtime.cloud.calls.save + runtime.cloud.calls.fetch).toBe(0) // guests never call the backend
    })
  }

  it('loads existing tasks unchanged', async () => {
    seedRealUser()
    renderApp('/tasks', { runtime: createFakeRuntime() })
    expect(screen.getByText('לסגור אולם')).toBeTruthy()
    expect(screen.getByText('טעימות')).toBeTruthy()
    expect(JSON.parse(localStorage.getItem(TASKS_STORAGE_KEY))).toEqual(REAL_TASKS)
  })

  it('older formats (v1, v2) are still migrated, and their keys are never deleted', () => {
    seedBudget({ event: { invitedGuests: '200', attendanceRate: '80', mealPrice: '300', averageGift: '400' }, expenses: [] })
    const v1 = localStorage.getItem(LEGACY_BUDGET_STORAGE_KEY)
    renderApp('/budget', { runtime: createFakeRuntime() })
    expect(screen.getByLabelText('כמה אורחים מזמינים?').value).toBe('200')
    expect(localStorage.getItem(LEGACY_BUDGET_STORAGE_KEY)).toBe(v1)
  })

  it('v2 data is migrated and the v2 key is kept', () => {
    seedBudgetV2({ event: { invitedGuests: '150', mealPrice: '250' } })
    const v2 = localStorage.getItem(PREVIOUS_BUDGET_STORAGE_KEY)
    renderApp('/budget', { runtime: createFakeRuntime() })
    expect(screen.getByLabelText('כמה אורחים מזמינים?').value).toBe('150')
    expect(localStorage.getItem(PREVIOUS_BUDGET_STORAGE_KEY)).toBe(v2)
  })

  it('signing up, signing in, editing in the account, declining import and signing out never touch guest data', async () => {
    const user = userEvent.setup()
    seedRealUser()
    const runtime = createFakeRuntime()
    runtime.addUser({ email: 'c@example.test', password: 'secret123' })
    renderApp('/login', { runtime })
    const before = snapshotGuestKeys()

    await user.type(await screen.findByLabelText('אימייל'), 'c@example.test')
    await user.type(screen.getByLabelText('סיסמה'), 'secret123')
    await user.click(screen.getByRole('button', { name: 'כניסה' }))
    const dialog = await screen.findByRole('dialog', { name: 'מצאנו נתונים בדפדפן הזה' }, { timeout: 5000 })
    await user.click(within(dialog).getByRole('button', { name: 'לא להעביר כלום' }))
    const invited = await screen.findByLabelText('כמה אורחים מזמינים?')
    expect(invited.value).toBe('') // the (empty) account, not the guest data
    await user.type(invited, '999')
    await waitFor(() => expect(screen.getByTestId('save-status').textContent).toContain('נשמר בחשבון'), { timeout: 6000 })
    expect(snapshotGuestKeys()).toEqual(before)

    await user.click(screen.getByRole('button', { name: /החשבון שלנו/ }))
    await user.click(screen.getByRole('menuitem', { name: 'יציאה' }))
    await waitFor(() => expect(screen.getByLabelText('כמה אורחים מזמינים?').value).toBe('320'))
    expect(snapshotGuestKeys()).toEqual(before)
  })

  it('deleting an account never touches guest data', async () => {
    const user = userEvent.setup()
    seedRealUser()
    const runtime = createFakeRuntime()
    runtime.addUser({ email: 'd@example.test' })
    localStorage.setItem('wedding-budget:account:user-1:import-handled', '{"at":1}')
    runtime.signInDirectly('d@example.test')
    const before = snapshotGuestKeys()
    renderApp('/account', { runtime })
    await user.click(await screen.findByRole('button', { name: 'מחיקת החשבון…' }))
    await user.type(screen.getByLabelText(/כדי לאשר/), 'מחיקה')
    await user.click(screen.getByRole('button', { name: 'מחיקת החשבון לצמיתות' }))
    await waitFor(() => expect(screen.getByLabelText('כמה אורחים מזמינים?').value).toBe('320'))
    expect(snapshotGuestKeys()).toEqual(before)
  })

  it('"start over" asks first, and keeps a restore point', async () => {
    const user = userEvent.setup()
    seedRealUser()
    vi.spyOn(window, 'confirm').mockReturnValue(false)
    renderApp('/budget')
    await user.click(screen.getByRole('button', { name: 'התחל מחדש' }))
    expect(JSON.parse(localStorage.getItem(BUDGET_STORAGE_KEY))).toEqual(MIGRATED_BUDGET)
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    await user.click(screen.getByRole('button', { name: 'התחל מחדש' }))
    expect(JSON.parse(localStorage.getItem('wedding-budget:restore-point')).budget.event.invitedGuests).toBe('320')
  })

  it('the what-if panel never writes to storage', async () => {
    seedRealUser()
    renderApp('/budget')
    const before = snapshotGuestKeys()
    const user = userEvent.setup()
    const meal = screen.getByLabelText('מחיר מנה בתרחיש (₪)')
    await user.clear(meal)
    await user.type(meal, '500')
    expect(snapshotGuestKeys()).toEqual(before)
  })
})

import { describe, expect, it } from 'vitest'
import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderApp } from './test/renderApp.jsx'
import { createFakeRuntime } from './test/fakeRuntime.js'
import { SAMPLES, seedBudgetV3 } from './test/helpers.js'
import { VISITED_KEY } from './lib/visitMarker.js'
import { BUDGET_STORAGE_KEY } from './lib/budgetStorage.js'
import { TASKS_STORAGE_KEY } from './lib/taskStorage.js'

const h1 = () => screen.getByRole('heading', { level: 1 })
const LANDING_H1 = 'החתונה שלכם, הכל במקום אחד'
const CALCULATOR_H1 = 'מתחתנים בראש שקט'
const main = () => within(screen.getByRole('main'))
const dump = () => Object.fromEntries(Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i)).map((k) => [k, localStorage.getItem(k)]))

describe('Landing page — new visitors', () => {
  it('shows the public landing page at "/" with both entry options', () => {
    renderApp('/', { runtime: createFakeRuntime() })
    expect(h1().textContent).toBe(LANDING_H1)
    expect(document.title).toBe('מתחתנים בראש שקט · החתונה שלכם, הכל במקום אחד')
    const [signup] = main().getAllByRole('link', { name: /הרשמה \/ התחברות/ })
    expect(signup.getAttribute('href')).toBe('/signup')
    const [guest] = main().getAllByRole('link', { name: 'שימוש ללא חשבון' })
    expect(guest.getAttribute('href')).toBe('/budget')
    expect(main().getAllByRole('link', { name: 'התחברות' })[0].getAttribute('href')).toBe('/login')
    expect(screen.getByText('בלי חשבון, הנתונים נשמרים רק בדפדפן הזה ולא מסתנכרנים אוטומטית בין מכשירים.')).toBeTruthy()
  })

  it('advertises only existing features; guest management is marked as coming soon', () => {
    renderApp('/')
    for (const title of ['מחשבון תקציב חכם', 'מעקב תשלומים ומקדמות', 'רשימת משימות', 'גיבוי ושחזור']) {
      expect(screen.getByRole('heading', { level: 3, name: title })).toBeTruthy()
    }
    const soon = screen.getByRole('heading', { level: 3, name: /ניהול אורחים/ })
    expect(within(soon).getByText('בקרוב')).toBeTruthy()
  })

  it('is accessible: one h1, a main landmark for the skip link, headed sections', () => {
    renderApp('/')
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1)
    expect(screen.getByRole('main').id).toBe('main-content')
    expect(screen.getByRole('link', { name: 'דלגו לתוכן הראשי' }).getAttribute('href')).toBe('#main-content')
    expect(screen.getAllByRole('heading', { level: 2 }).length).toBeGreaterThanOrEqual(3)
  })

  it('shows the public artwork, with no personal photo anywhere', () => {
    renderApp('/')
    expect(screen.getByTestId('brand-illustration').querySelector('img').getAttribute('src')).not.toMatch(/\/images\/couple-/)
    expect(document.body.innerHTML).not.toMatch(/couple-\d|הזוג שמאחורי האתר|לקראת החתונה שלנו/)
  })

  it('without accounts (feature off) offers only the guest option, as the primary button', () => {
    renderApp('/')
    expect(main().queryByRole('link', { name: /הרשמה/ })).toBeNull()
    const [guest] = main().getAllByRole('link', { name: 'שימוש ללא חשבון' })
    expect(guest.className).toContain('btn-gold')
  })

  it('guest entry opens the calculator without an account and touches no existing data', async () => {
    const user = userEvent.setup()
    // Irrelevant / empty values that must not count as "returning", and must survive untouched.
    localStorage.setItem(TASKS_STORAGE_KEY, JSON.stringify({ version: 1, tasks: [] }))
    localStorage.setItem('other-app:state', '{"keep":true}')
    localStorage.setItem(BUDGET_STORAGE_KEY, '{corrupted')
    const runtime = createFakeRuntime()
    renderApp('/', { runtime })
    expect(h1().textContent).toBe(LANDING_H1)
    const before = dump()

    await user.click(main().getAllByRole('link', { name: 'שימוש ללא חשבון' })[0])
    expect(h1().textContent).toBe(CALCULATOR_H1)
    expect(screen.getByLabelText('כמה אורחים מזמינים?')).toBeTruthy()
    expect(JSON.parse(localStorage.getItem(VISITED_KEY))).toMatchObject({ v: 1 })
    expect(localStorage.getItem('other-app:state')).toBe(before['other-app:state'])
    expect(localStorage.getItem(TASKS_STORAGE_KEY)).toBe(before[TASKS_STORAGE_KEY])
    expect(localStorage.getItem('wedding-budget:auth')).toBeNull() // no account was created or needed
  })

  it('sign-up entry opens the existing sign-up page (with the e-mail verification flow)', async () => {
    const user = userEvent.setup()
    renderApp('/', { runtime: createFakeRuntime() })
    await user.click(main().getAllByRole('link', { name: /הרשמה \/ התחברות/ })[0])
    expect(await screen.findByLabelText('אימייל')).toBeTruthy()
    expect(document.title).toContain('יצירת חשבון')
  })
})

describe('Landing page — returning visitors and couples', () => {
  it('a guest with saved data goes straight to the calculator from "/", with the data intact', () => {
    seedBudgetV3(SAMPLES.profit)
    const before = dump()
    renderApp('/')
    expect(h1().textContent).toBe(CALCULATOR_H1)
    expect(screen.getByLabelText('כמה אורחים מזמינים?').value).toBe('300')
    expect(localStorage.getItem('wedding-budget:v3')).toBe(before['wedding-budget:v3'])
  })

  it('someone who entered before (marker only) skips the landing page', () => {
    localStorage.setItem(VISITED_KEY, JSON.stringify({ v: 1, at: 1 }))
    renderApp('/')
    expect(h1().textContent).toBe(CALCULATOR_H1)
  })

  it('old links to the calculator section keep working for new visitors', () => {
    renderApp('/#calculator')
    expect(h1().textContent).toBe(CALCULATOR_H1)
  })

  it('/welcome always shows the landing page, even for returning visitors', () => {
    seedBudgetV3(SAMPLES.profit)
    renderApp('/welcome')
    expect(h1().textContent).toBe(LANDING_H1)
  })

  it('a signed-in couple goes from "/" to their plan, and /welcome offers a way back instead of sign-up', async () => {
    const runtime = createFakeRuntime()
    runtime.addUser({ email: 'couple@example.test', partner1: 'דנה', partner2: 'יואב' })
    runtime.signInDirectly('couple@example.test')
    localStorage.setItem('wedding-budget:account:user-1:import-handled', '{"at":1}')
    const view = renderApp('/', { runtime })
    expect((await screen.findAllByText('דנה ויואב')).length).toBeGreaterThan(0)
    expect(h1().textContent).toContain('החתונה של')
    view.unmount()

    renderApp('/welcome', { runtime })
    expect(h1().textContent).toBe(LANDING_H1)
    expect(await main().findAllByRole('link', { name: /המשיכו לתכנון/ })).toHaveLength(2)
    expect(main().queryByRole('link', { name: /הרשמה/ })).toBeNull()
  })

  it('the footer links back to the landing page from inside the app', async () => {
    const user = userEvent.setup()
    renderApp('/budget')
    await user.click(screen.getByRole('link', { name: 'על מתחתנים בראש שקט' }))
    expect(h1().textContent).toBe(LANDING_H1)
  })
})

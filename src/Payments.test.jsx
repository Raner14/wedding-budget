/**
 * Payment & deposit tracking in the calculator UI: vendor and venue payments, the payment
 * summary, the entry cap, historical overpayments, persistence and accounts.
 */
import { describe, expect, it } from 'vitest'
import { cleanup, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderApp } from './test/renderApp.jsx'
import { createFakeRuntime } from './test/fakeRuntime.js'
import { normalize, seedBudgetCurrent, seedBudgetV3 } from './test/helpers.js'
import { BUDGET_STORAGE_KEY, V3_BUDGET_STORAGE_KEY } from './lib/budgetStorage.js'
import { emptyDoc } from './data/docs.js'

// 200 guests × 100% × ₪350 = ₪70,000 venue; photographer ₪13,000; DJ ₪6,000 → ₪89,000 in total.
const EVENT = { invitedGuests: '200', attendanceRate: '100', mealPrice: '350', averageGift: '500' }
const EXPENSES = [
  { id: 'photographer', name: 'צלם', amount: '13,000' },
  { id: 'dj', name: 'די-ג׳יי', amount: '6,000' },
]

const paidField = (name) => screen.getByRole('textbox', { name: `שולם עד כה עבור ${name} (₪)` })
const venuePaidField = () => screen.getByLabelText('שולם לאולם עד כה (₪)')
const summary = () => within(screen.getByRole('region', { name: 'מצב התשלומים' }))
const money = (testId) => normalize(summary().getByTestId(testId).textContent)
const balance = () => normalize(screen.getByTestId('balance').textContent)
const stored = () => JSON.parse(localStorage.getItem(BUDGET_STORAGE_KEY))
/** Finds an element whose own normalized text contains `text` (Intl adds bidi marks and NBSPs). */
const byText = (text) => screen.getByText((_content, el) => el.children.length === 0 && normalize(el.textContent).includes(text))

describe('payment tracking — vendors', () => {
  it('records a vendor payment and shows what is left, without changing the balance', async () => {
    const user = userEvent.setup()
    seedBudgetCurrent({ event: EVENT, expenses: EXPENSES })
    renderApp()
    const balanceBefore = balance()
    expect(money('payments-total')).toContain('89,000')
    expect(money('payments-paid')).toContain('0')
    expect(money('payments-remaining')).toContain('89,000')

    await user.type(paidField('צלם'), '3000')
    expect(byText('נותר לשלם 10,000 ₪')).toBeTruthy()
    expect(money('payments-paid')).toContain('3,000')
    expect(money('payments-remaining')).toContain('86,000')
    expect(money('payments-total')).toContain('89,000')
    expect(balance()).toBe(balanceBefore)

    // Another payment: update the cumulative amount.
    await user.clear(paidField('צלם'))
    await user.type(paidField('צלם'), '5000')
    await user.tab()
    expect(paidField('צלם').value).toBe('5,000')
    expect(money('payments-remaining')).toContain('84,000')
    expect(stored().expenses[0]).toEqual({ id: 'photographer', name: 'צלם', amount: '13,000', paid: '5,000' })
  })

  it('accepts 0 and an exact full payment', async () => {
    const user = userEvent.setup()
    seedBudgetCurrent({ event: EVENT, expenses: EXPENSES })
    renderApp()
    await user.type(paidField('די-ג׳יי'), '0')
    expect(paidField('די-ג׳יי').getAttribute('aria-invalid')).toBeNull()
    await user.clear(paidField('די-ג׳יי'))
    await user.type(paidField('די-ג׳יי'), '6000')
    expect(screen.getByText('שולם במלואו')).toBeTruthy()
  })

  it('an empty payment field shows no error', () => {
    seedBudgetCurrent({ event: EVENT, expenses: EXPENSES })
    renderApp()
    expect(paidField('צלם').value).toBe('')
    expect(paidField('צלם').getAttribute('aria-invalid')).toBeNull()
    expect(screen.queryByText(/שולם/, { selector: '.error span' })).toBeNull()
  })

  it('refuses a new payment above the cost with a friendly Hebrew message, and keeps the recorded value', async () => {
    const user = userEvent.setup()
    seedBudgetCurrent({ event: EVENT, expenses: [{ ...EXPENSES[0], paid: '3,000' }, EXPENSES[1]] })
    renderApp()
    const field = paidField('צלם')
    await user.clear(field)
    await user.type(field, '15000')
    expect(field.getAttribute('aria-invalid')).toBe('true')
    expect(screen.getByText('הסכום ששולם לא יכול לעבור את עלות ההוצאה (13,000 ₪)')).toBeTruthy()
    expect(stored().expenses[0].paid).not.toBe('15000')
    await user.tab()
    // Leaving the field restores the last recorded amount (nothing was recorded above the cost).
    expect(field.getAttribute('aria-invalid')).toBeNull()
    expect(stored().expenses[0].paid).not.toBe('15000')
    expect(Number(stored().expenses[0].paid.replace(/,/g, '') || 0)).toBeLessThanOrEqual(13_000)
  })

  it('asks for the cost first when an expense has none', async () => {
    const user = userEvent.setup()
    seedBudgetCurrent({ event: EVENT, expenses: [{ id: 'x', name: 'פרחים', amount: '' }] })
    renderApp()
    await user.type(paidField('פרחים'), '500')
    expect(screen.getByText('קודם צריך להזין את עלות ההוצאה')).toBeTruthy()
  })

  it('negative amounts get a clear Hebrew error', async () => {
    const user = userEvent.setup()
    seedBudgetCurrent({ event: EVENT, expenses: EXPENSES })
    renderApp()
    await user.type(paidField('צלם'), '-500')
    expect(screen.getByText('הסכום ששולם לא יכול להיות שלילי')).toBeTruthy()
    expect(paidField('צלם').getAttribute('aria-invalid')).toBe('true')
  })

  it('lowering a cost below what was paid keeps the payment and warns about the overpayment', async () => {
    const user = userEvent.setup()
    seedBudgetCurrent({ event: EVENT, expenses: [{ ...EXPENSES[0], paid: '13,000' }, EXPENSES[1]] })
    renderApp()
    const amount = screen.getByRole('textbox', { name: 'סכום עבור צלם (₪)' })
    await user.clear(amount)
    await user.type(amount, '10000')
    expect(paidField('צלם').value).toBe('13,000')
    expect(stored().expenses[0].paid).toBe('13,000')
    expect(byText('שולמו 3,000 ₪ יותר מהעלות הנוכחית (10,000 ₪)')).toBeTruthy()
    expect(money('payments-overpaid')).toContain('3,000')
    expect(summary().getByText('שולם יותר מהעלות הנוכחית')).toBeTruthy()
    // The photographer's extra 3,000 does not reduce what is still owed to others.
    expect(money('payments-remaining')).toContain('76,000')
  })
})

describe('payment tracking — venue', () => {
  it('records the venue payment next to the calculated venue cost', async () => {
    const user = userEvent.setup()
    seedBudgetCurrent({ event: EVENT, expenses: EXPENSES })
    renderApp()
    const balanceBefore = balance()
    await user.type(venuePaidField(), '20000')
    await user.tab()
    expect(venuePaidField().value).toBe('20,000')
    expect(byText('נותר לשלם 50,000 ₪')).toBeTruthy()
    expect(money('payments-paid')).toContain('20,000')
    expect(money('payments-remaining')).toContain('69,000')
    expect(money('payments-total')).toContain('89,000')
    expect(balance()).toBe(balanceBefore)
    expect(stored().payments).toEqual({ venuePaid: '20,000' })
  })

  it('caps new venue payments at the calculated venue cost', async () => {
    const user = userEvent.setup()
    seedBudgetCurrent({ event: EVENT, expenses: EXPENSES })
    renderApp()
    await user.type(venuePaidField(), '80000')
    expect(screen.getByText('הסכום ששולם לא יכול לעבור את עלות האולם (70,000 ₪)')).toBeTruthy()
  })

  it('when the calculated venue cost drops, the recorded payment is kept and the overpayment shown', async () => {
    const user = userEvent.setup()
    seedBudgetCurrent({ event: EVENT, expenses: EXPENSES, payments: { venuePaid: '20,000' } })
    renderApp()
    const guests = screen.getByLabelText('כמה אורחים מזמינים?')
    await user.clear(guests)
    await user.type(guests, '50') // 50 × 350 = 17,500
    expect(venuePaidField().value).toBe('20,000')
    expect(stored().payments.venuePaid).toBe('20,000')
    expect(money('payments-overpaid')).toContain('2,500')
    expect(byText('אולם ומנות: 2,500 ₪')).toBeTruthy()
    expect(money('payments-paid')).toContain('20,000')
    expect(money('payments-remaining')).toContain('19,000') // the vendors are still owed in full
  })
})

describe('payment tracking — persistence and accessibility', () => {
  it('guest payments survive a reload', async () => {
    const user = userEvent.setup()
    seedBudgetCurrent({ event: EVENT, expenses: EXPENSES })
    renderApp()
    await user.type(paidField('צלם'), '3000')
    await user.type(venuePaidField(), '20000')
    cleanup()
    renderApp()
    expect(paidField('צלם').value).toBe('3,000') // formatted when the field was left
    expect(venuePaidField().value).toBe('20000')
    expect(money('payments-paid')).toContain('23,000')
  })

  it('an existing version-3 budget loads with nothing paid and identical numbers; its key is kept', () => {
    seedBudgetV3({ event: EVENT, expenses: EXPENSES })
    const v3 = localStorage.getItem(V3_BUDGET_STORAGE_KEY)
    renderApp()
    expect(paidField('צלם').value).toBe('')
    expect(venuePaidField().value).toBe('')
    expect(money('payments-total')).toContain('89,000')
    expect(money('payments-remaining')).toContain('89,000')
    expect(localStorage.getItem(V3_BUDGET_STORAGE_KEY)).toBe(v3)
  })

  it('keyboard: the payment field follows its cost field, and has a visible label', async () => {
    const user = userEvent.setup()
    seedBudgetCurrent({ event: EVENT, expenses: EXPENSES })
    renderApp()
    screen.getByRole('textbox', { name: 'סכום עבור צלם (₪)' }).focus()
    await user.tab()
    expect(document.activeElement).toBe(paidField('צלם'))
    expect(paidField('צלם').closest('.pay-field').querySelector('label').textContent).toBe('שולם עד כה (₪)')
    await user.keyboard('2500')
    expect(paidField('צלם').value).toBe('2500')
  })

  it('shows payment progress', async () => {
    seedBudgetCurrent({ event: EVENT, expenses: [{ ...EXPENSES[0], paid: '13,000' }, EXPENSES[1]], payments: { venuePaid: '31,500' } })
    renderApp()
    const progress = summary().getByRole('progressbar', { name: 'חלק העלות ששולם' })
    expect(progress.getAttribute('aria-valuenow')).toBe('50') // 44,500 of 89,000
  })
})

describe('payment tracking — accounts', () => {
  it('a signed-in couple\'s payments are saved to the cloud document', async () => {
    const user = userEvent.setup()
    const runtime = createFakeRuntime()
    const account = runtime.addUser({ email: 'pay@example.test' })
    const doc = emptyDoc('budget')
    runtime.cloud.write(account.wedding.id, 'budget', {
      ...doc,
      event: { ...doc.event, ...EVENT },
      expenses: EXPENSES.map((e) => ({ ...e, paid: '' })),
    })
    runtime.signInDirectly('pay@example.test')
    renderApp('/budget', { runtime })
    await user.type(await screen.findByRole('textbox', { name: 'שולם עד כה עבור צלם (₪)' }), '3000')
    await user.type(venuePaidField(), '20000')
    await waitFor(() => {
      const saved = runtime.cloud.row(account.wedding.id, 'budget').data
      expect(saved.expenses[0].paid).toBe('3,000')
      expect(saved.payments.venuePaid).toBe('20000')
      expect(saved.version).toBe(4)
    }, { timeout: 6000 })
  })
})

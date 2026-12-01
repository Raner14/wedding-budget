import { describe, expect, it } from 'vitest'
import { fireEvent, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderApp } from './test/renderApp.jsx'
import { BUDGET_STORAGE_KEY } from './lib/budgetStorage.js'
import { moneyRange } from './components/calculator/scenarioRange.js'
import { normalize, SAMPLES, seedBudget, seedBudgetCurrent } from './test/helpers.js'

const slider = (label) => screen.getByLabelText(label)
const MEAL = 'המנה מתייקרת?'
const RATE = 'פחות אורחים מגיעים?'
const GIFT = 'המתנות משתנות?'
const MEAL_INPUT = 'מחיר מנה בתרחיש (₪)'
const RATE_INPUT = 'אחוז הגעה בתרחיש (%)'
const GIFT_INPUT = 'מתנה ממוצעת בתרחיש (₪)'
const move = (label, value) => fireEvent.change(slider(label), { target: { value: String(value) } })
const scenario = () => normalize(screen.getByTestId('scenario-balance').textContent)
const diff = () => normalize(screen.getByTestId('scenario-diff').textContent)
const hint = (label) => normalize(document.getElementById(`${slider(label).id}-hint`).textContent)
const compare = (label) => normalize(screen.getByTestId(`${slider(label).id}-compare`).textContent)

async function typeExact(user, label, text) {
  const input = screen.getByLabelText(label)
  await user.clear(input)
  if (text) await user.type(input, text)
  return input
}

describe('moneyRange', () => {
  it('anchors a practical range on the entered value', () => {
    expect(moneyRange(350, 1000)).toEqual({ min: 170, max: 530 })
    expect(moneyRange(505, 2000)).toEqual({ min: 250, max: 760 })
  })
  it('spans at least ±₪50 and never goes below 0', () => {
    expect(moneyRange(40, 1000)).toEqual({ min: 0, max: 90 })
  })
  it('uses a default range when the entered value is 0', () => {
    expect(moneyRange(0, 1000)).toEqual({ min: 0, max: 1000 })
  })
})

describe('What-if scenarios', () => {
  it('starts neutral: the scenario equals the current balance and shows the entered values', () => {
    seedBudget(SAMPLES.profit)
    renderApp()
    expect(scenario()).toContain('רווח צפוי')
    expect(scenario()).toContain('9,525')
    expect(diff()).toContain('ללא שינוי')
    expect(screen.getByLabelText(MEAL_INPUT).value).toBe('350')
    expect(screen.getByLabelText(GIFT_INPUT).value).toBe('505')
    expect(screen.getByLabelText(RATE_INPUT).value).toBe('85')
    expect(compare(MEAL)).toContain('בנתונים 350')
    expect(compare(MEAL)).toContain('ללא שינוי')
    expect(screen.getByRole('button', { name: 'איפוס תרחיש' }).disabled).toBe(true)
  })

  it('meal price slider works in shekels with ₪1 steps', () => {
    seedBudget(SAMPLES.profit)
    renderApp()
    const meal = slider(MEAL)
    expect(meal.step).toBe('1')
    expect(meal.min).toBe('170')
    expect(meal.max).toBe('530')
    move(MEAL, 351)
    expect(screen.getByLabelText(MEAL_INPUT).value).toBe('351')
    // 255 × 1 = 255 more
    expect(diff()).toContain('ירידה של')
    expect(diff()).toContain('255')
    expect(compare(MEAL)).toContain('+1')
  })

  it('meal price 385 (+10%): venue 98,175, balance +600 (−8,925)', () => {
    seedBudget(SAMPLES.profit)
    renderApp()
    move(MEAL, 385)
    expect(compare(MEAL)).toContain('בתרחיש 385')
    expect(compare(MEAL)).toContain('+35')
    expect(compare(MEAL)).toContain('(+10%)')
    expect(scenario()).toContain('רווח צפוי')
    expect(scenario()).toContain('600')
    expect(diff()).toContain('ירידה של')
    expect(diff()).toContain('8,925')
    expect(slider(MEAL).getAttribute('aria-valuetext')).toBe('385 שקלים למנה, 35 שקלים יותר מהנתונים שהזנתם')
  })

  it('typing an exact amount moves the slider and the scenario', async () => {
    const user = userEvent.setup()
    seedBudget(SAMPLES.profit)
    renderApp()
    await typeExact(user, MEAL_INPUT, '385')
    expect(slider(MEAL).value).toBe('385')
    expect(scenario()).toContain('600')
  })

  it('accepts a typed amount outside the slider range (thumb clamps, the value is used)', async () => {
    const user = userEvent.setup()
    seedBudget(SAMPLES.profit)
    renderApp()
    await typeExact(user, MEAL_INPUT, '1000')
    expect(slider(MEAL).value).toBe('530')
    // 255×1,000 + 30,000 = 285,000 ; gifts 255×505 = 128,775 → −156,225
    expect(scenario()).toContain('הפסד צפוי')
    expect(scenario()).toContain('156,225')
  })

  it('shows an error for invalid typing and keeps the last valid value', async () => {
    const user = userEvent.setup()
    seedBudget(SAMPLES.profit)
    renderApp()
    const input = await typeExact(user, MEAL_INPUT, '360')
    await user.type(input, 'א')
    expect(input.getAttribute('aria-invalid')).toBe('true')
    expect(screen.getByRole('alert').textContent).toContain('מספר שלם')
    expect(slider(MEAL).value).toBe('360')
    await user.tab()
    expect(input.value).toBe('360')
  })

  it('moves an overridden reserve meal price by the same percentage', () => {
    // 210 guests, no minimum; 10 reserve guests billed at an overridden ₪200.
    seedBudgetCurrent({
      event: { invitedGuests: '300', attendanceRate: '70', mealPrice: '380', averageGift: '450', reserveAvailable: '10', reserveGuests: '10', reserveMealPrice: '200' },
      expenses: [{ id: 'x', name: 'הוצאות', amount: '30,000' }],
    })
    renderApp()
    move(MEAL, 418)
    expect(hint(MEAL)).toContain('220')
    // 210×418 + 10×220 + 30,000 = 119,980 ; gifts 220×450 = 99,000 → −20,980 ; before −12,800 → diff −8,180
    expect(scenario()).toContain('20,980')
    expect(diff()).toContain('8,180')
  })

  it('attendance 70% with 1% steps: 210 guests, the 250 minimum is billed, balance −11,450', () => {
    seedBudget(SAMPLES.profit)
    renderApp()
    expect(slider(RATE).step).toBe('1')
    move(RATE, 70)
    expect(hint(RATE)).toContain('≈ 210 אורחים מגיעים (מתוך 300)')
    expect(screen.getByLabelText(RATE_INPUT).value).toBe('70')
    expect(scenario()).toContain('הפסד צפוי')
    expect(scenario()).toContain('11,450')
    expect(diff()).toContain('20,975')
  })

  it('attendance can be typed below the slider minimum but not above 100', async () => {
    const user = userEvent.setup()
    seedBudget(SAMPLES.profit)
    renderApp()
    await typeExact(user, RATE_INPUT, '20')
    expect(slider(RATE).value).toBe('30')
    expect(hint(RATE)).toContain('≈ 60 אורחים')
    const input = await typeExact(user, RATE_INPUT, '101')
    expect(input.getAttribute('aria-invalid')).toBe('true')
    expect(hint(RATE)).toContain('≈ 30 אורחים') // last valid value: "10"
  })

  it('average gift 455: balance −3,225', () => {
    seedBudget(SAMPLES.profit)
    renderApp()
    move(GIFT, 455)
    expect(compare(GIFT)).toContain('−50')
    expect(scenario()).toContain('הפסד צפוי')
    expect(scenario()).toContain('3,225')
    expect(diff()).toContain('12,750')
  })

  it('combines all three adjustments', () => {
    seedBudget(SAMPLES.profit)
    renderApp()
    move(MEAL, 420)
    move(RATE, 90) // 270 guests
    move(GIFT, 556)
    // 270×420 + 30,000 = 143,400 ; gifts 270×556 = 150,120 → +6,720
    expect(scenario()).toContain('רווח צפוי')
    expect(scenario()).toContain('6,720')
  })

  it('never changes the entered data or what is saved', async () => {
    const user = userEvent.setup()
    seedBudget(SAMPLES.profit)
    renderApp()
    const savedBefore = localStorage.getItem(BUDGET_STORAGE_KEY)
    move(MEAL, 500)
    move(RATE, 50)
    await typeExact(user, GIFT_INPUT, '300')
    expect(screen.getByLabelText('מחיר למנה (₪)').value).toBe('350')
    expect(screen.getByLabelText('אחוז הגעה צפוי (%)').value).toBe('85')
    expect(normalize(screen.getByTestId('balance').textContent)).toContain('9,525')
    expect(localStorage.getItem(BUDGET_STORAGE_KEY)).toBe(savedBefore)
  })

  it('reset restores the current entered values', async () => {
    const user = userEvent.setup()
    seedBudget(SAMPLES.profit)
    renderApp()
    move(MEAL, 400)
    move(RATE, 60)
    move(GIFT, 600)
    await user.click(screen.getByRole('button', { name: 'איפוס תרחיש' }))
    expect(slider(MEAL).value).toBe('350')
    expect(slider(RATE).value).toBe('85')
    expect(slider(GIFT).value).toBe('505')
    expect(screen.getByLabelText(MEAL_INPUT).value).toBe('350')
    expect(diff()).toContain('ללא שינוי')
  })

  it('follows the entered values until the user changes the scenario', async () => {
    const user = userEvent.setup()
    seedBudget(SAMPLES.profit)
    renderApp()
    await typeExact(user, 'אחוז הגעה צפוי (%)', '90')
    await typeExact(user, 'מחיר למנה (₪)', '360')
    expect(slider(RATE).value).toBe('90')
    expect(slider(MEAL).value).toBe('360')
    expect(diff()).toContain('ללא שינוי')
  })

  it('uses the exact entered rate below the slider minimum (no phantom difference)', () => {
    seedBudget({ ...SAMPLES.profit, event: { ...SAMPLES.profit.event, attendanceRate: '20' } })
    renderApp()
    expect(slider(RATE).value).toBe('30') // the thumb is clamped to the slider range…
    expect(screen.getByLabelText(RATE_INPUT).value).toBe('20')
    expect(diff()).toContain('ללא שינוי') // …but the scenario uses 20%
  })

  it('PageUp / PageDown move a money slider by ₪10', () => {
    seedBudget(SAMPLES.profit)
    renderApp()
    fireEvent.keyDown(slider(MEAL), { key: 'PageUp' })
    expect(slider(MEAL).value).toBe('360')
    fireEvent.keyDown(slider(MEAL), { key: 'PageDown' })
    fireEvent.keyDown(slider(MEAL), { key: 'PageDown' })
    expect(slider(MEAL).value).toBe('340')
  })

  it('is disabled with an explanation while fields are invalid or empty', async () => {
    const user = userEvent.setup()
    renderApp()
    expect(screen.getByText('הזינו פרטי אירוע כדי לבחון תרחישים.')).toBeTruthy()
    expect(slider(MEAL).disabled).toBe(true)
    expect(screen.getByLabelText(MEAL_INPUT).disabled).toBe(true)
    await user.type(screen.getByLabelText('כמה אורחים מזמינים?'), 'x')
    expect(screen.getByText('יש לתקן את השדות המסומנים כדי לבחון תרחישים.')).toBeTruthy()
    expect(slider(GIFT).disabled).toBe(true)
  })
})

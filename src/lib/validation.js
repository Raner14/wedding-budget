/**
 * Converts the raw form state (strings exactly as typed) into validated numbers
 * for `budget.js`, plus field-level Hebrew error messages.
 *
 * The state keeps strings so we can tell "empty" from 0 and show an error on
 * input like "12א" without losing what the user typed.
 */
import { calculateBudget, paymentStatus } from './budget.js'
import { formatNumber } from './format.js'

export const MAX_COUNT = 5_000
export const MAX_MONEY = 10_000_000
export const MAX_EXPENSE_NAME_LENGTH = 60
export const MAX_FAMILY_LABEL_LENGTH = 60

export const MESSAGES = {
  notWhole: 'יש להזין מספר שלם, למשל 15,000',
  maxCount: 'המספר המקסימלי הוא 5,000',
  maxMoney: 'הסכום המקסימלי הוא ₪10,000,000',
  rateRange: 'אחוז ההגעה צריך להיות בין 0 ל-100',
  reserveGuestsOverAvailable: (available) =>
    available === 0 ? 'קודם צריך להזין כמה מקומות רזרבה יש' : `לא יותר ממספר מקומות הרזרבה (${formatNumber(available)})`,
  familyLabelRequired: 'יש לכתוב ממי המתנה',
  familyLabelTooLong: `התיאור יכול להכיל עד ${MAX_FAMILY_LABEL_LENGTH} תווים`,
  expenseNameRequired: 'יש להזין שם להוצאה',
  expenseNameTooLong: `שם ההוצאה יכול להכיל עד ${MAX_EXPENSE_NAME_LENGTH} תווים`,
  paidNegative: 'הסכום ששולם לא יכול להיות שלילי',
  paidOverExpense: (cost) =>
    cost === 0 ? 'קודם צריך להזין את עלות ההוצאה' : `הסכום ששולם לא יכול לעבור את עלות ההוצאה (${formatNumber(cost)} ₪)`,
  paidOverVenue: (cost) =>
    cost === 0 ? 'קודם צריך למלא את פרטי האירוע כדי לחשב את עלות האולם' : `הסכום ששולם לא יכול לעבור את עלות האולם (${formatNumber(cost)} ₪)`,
}

/**
 * Numeric event fields, keyed by state/value field name.
 * `optional`: an empty field means "same as the regular value" and parses to null.
 */
export const EVENT_FIELD_RULES = {
  invitedGuests: { max: MAX_COUNT, maxMessage: MESSAGES.maxCount },
  attendanceRate: { max: 100, maxMessage: MESSAGES.rateRange },
  mealPrice: { max: MAX_MONEY, maxMessage: MESSAGES.maxMoney },
  minimumMeals: { max: MAX_COUNT, maxMessage: MESSAGES.maxCount },
  averageGift: { max: MAX_MONEY, maxMessage: MESSAGES.maxMoney },
  reserveAvailable: { max: MAX_COUNT, maxMessage: MESSAGES.maxCount },
  reserveGuests: { max: MAX_COUNT, maxMessage: MESSAGES.maxCount },
  reserveMealPrice: { max: MAX_MONEY, maxMessage: MESSAGES.maxMoney, optional: true },
  reserveGift: { max: MAX_MONEY, maxMessage: MESSAGES.maxMoney, optional: true },
}

export const EVENT_FIELDS = Object.keys(EVENT_FIELD_RULES)

/** Plain digits, or digits with correctly placed thousands separators ("15,000", "1 234 567"). */
const WHOLE_NUMBER = /^(?:\d+|\d{1,3}(?:,\d{3})+|\d{1,3}(?: \d{3})+)$/

/**
 * Parses a whole, non-negative number. An empty string means 0.
 * Separators are accepted only in real thousands positions, so a decimal comma
 * such as "350,5" is rejected instead of silently becoming 3,505.
 * @param {string} raw
 * @returns {{ value: number } | { error: string }}
 */
export function parseWhole(raw) {
  const text = String(raw ?? '').trim()
  if (text === '') return { value: 0 }
  if (!WHOLE_NUMBER.test(text)) return { error: MESSAGES.notWhole }
  return { value: Number(text.replace(/[, ]/g, '')) }
}

/**
 * Display formatting applied when a whole-number field loses focus:
 * "15000" → "15,000". Empty or invalid input is returned unchanged so the
 * user's text (and its error) is never lost.
 * @param {string} raw
 * @returns {string}
 */
export function formatWholeInput(raw) {
  if (String(raw ?? '').trim() === '') return raw
  const parsed = parseWhole(raw)
  return 'value' in parsed ? formatNumber(parsed.value) : raw
}

/** Validates a money amount; returns { value } or { error }. */
function parseMoney(raw) {
  const parsed = parseWhole(raw)
  if ('error' in parsed) return parsed
  if (parsed.value > MAX_MONEY) return { error: MESSAGES.maxMoney }
  return parsed
}

/**
 * Validates an amount already paid ("שולם עד כה"). Empty or missing means 0.
 * It is NOT compared with the cost here: a cost lowered after a payment must never turn a
 * recorded payment into an error (that is reported as an overpayment instead). New entries
 * are capped by `checkNewPayment`.
 * @param {string | undefined} raw
 */
export function parsePaid(raw) {
  if (/^\s*[-−]/.test(String(raw ?? ''))) return { error: MESSAGES.paidNegative }
  return parseMoney(raw)
}

/**
 * The cap applied while the user ENTERS a payment: no more than the obligation's current cost.
 * Format errors are left to `parseBudget` (they are shown like any other invalid field).
 * @param {string} raw         The value being typed.
 * @param {number | null} cost Current cost; null when unknown (other fields still invalid).
 * @param {'expense' | 'venue'} kind
 * @returns {string | null}    A Hebrew message, or null when the entry is acceptable.
 */
export function checkNewPayment(raw, cost, kind) {
  const parsed = parsePaid(raw)
  if (!('value' in parsed) || cost === null || parsed.value <= cost) return null
  return kind === 'venue' ? MESSAGES.paidOverVenue(cost) : MESSAGES.paidOverExpense(cost)
}

/**
 * Validates a list of named amounts (expenses, family gifts). A name is required only
 * once the row has an amount, so a freshly added empty row is never an error.
 */
function parseNamedAmounts(items, nameKey, { maxLength, tooLong, required, withPaid = false }) {
  const errors = {}
  let errorCount = 0
  const values = items.map((item) => {
    const fieldErrors = {}
    const parsed = parseMoney(item.amount)
    const amount = 'value' in parsed ? parsed.value : 0
    if ('error' in parsed) fieldErrors.amount = parsed.error
    const paidParsed = withPaid ? parsePaid(item.paid) : null
    if (paidParsed && 'error' in paidParsed) fieldErrors.paid = paidParsed.error

    const name = item[nameKey].trim()
    if (name.length > maxLength) fieldErrors[nameKey] = tooLong
    else if (name === '' && amount > 0) fieldErrors[nameKey] = required

    const count = Object.keys(fieldErrors).length
    if (count > 0) {
      errors[item.id] = fieldErrors
      errorCount += count
    }
    const value = { id: item.id, [nameKey]: item[nameKey], amount }
    if (withPaid) value.paid = 'value' in paidParsed ? paidParsed.value : 0
    return value
  })
  const amountsValid = Object.values(errors).every((e) => !e.amount)
  return { values, errors, errorCount, total: amountsValid ? values.reduce((sum, v) => sum + v.amount, 0) : null }
}

/**
 * @typedef {Object} ParsedBudget
 * @property {import('./budget.js').BudgetValues | null} values  Null when any field is invalid.
 * @property {{ event: Record<string, string>, expenses: Record<string, object>, family: Record<string, object> }} errors
 * @property {number} errorCount
 * @property {boolean} isEmpty   True when there is nothing to calculate yet.
 * @property {object | null} eventResult    Venue & reserve result (no expenses or family gifts), as soon as the event fields are valid.
 * @property {number | null} venueCost      Available as soon as the event fields are valid.
 * @property {number | null} expensesTotal  Sum of additional expenses; null while an amount is invalid.
 * @property {number | null} familyTotal    Sum of family gifts (0 when disabled); null while an amount is invalid.
 * @property {{ venue: object | null, expenses: Record<string, object> }} rowPayments
 *   Per-obligation `paymentStatus` for the input rows, available as soon as that row's cost is
 *   valid (venue: once the event fields are valid). An invalid payment counts as 0 there.
 */

/**
 * @param {{
 *   event: Record<string, string>,
 *   expenses: {id: string, name: string, amount: string, paid?: string}[],
 *   familyGifts: { enabled: boolean, items: {id: string, label: string, amount: string}[] },
 *   payments?: { venuePaid?: string },
 * }} state
 * @returns {ParsedBudget}
 */
export function parseBudget(state) {
  const errors = { event: {}, expenses: {}, family: {} }
  let errorCount = 0
  const values = {}

  for (const field of EVENT_FIELDS) {
    const rule = EVENT_FIELD_RULES[field]
    const raw = state.event[field]
    if (rule.optional && String(raw ?? '').trim() === '') {
      values[field] = null
      continue
    }
    const parsed = parseWhole(raw)
    if ('error' in parsed) errors.event[field] = parsed.error
    else if (parsed.value > rule.max) errors.event[field] = rule.maxMessage
    else values[field] = parsed.value
    if (errors.event[field]) errorCount++
  }

  const reserveCountsValid = !errors.event.reserveAvailable && !errors.event.reserveGuests
  if (reserveCountsValid && values.reserveGuests > values.reserveAvailable) {
    errors.event.reserveGuests = MESSAGES.reserveGuestsOverAvailable(values.reserveAvailable)
    errorCount++
  }

  const expenses = parseNamedAmounts(state.expenses, 'name', {
    maxLength: MAX_EXPENSE_NAME_LENGTH, tooLong: MESSAGES.expenseNameTooLong, required: MESSAGES.expenseNameRequired, withPaid: true,
  })
  values.expenses = expenses.values
  errors.expenses = expenses.errors
  errorCount += expenses.errorCount

  // Disabled family gifts are hidden and not counted, so they can never block the summary.
  values.familyGiftsEnabled = state.familyGifts.enabled
  let familyTotal = 0
  if (state.familyGifts.enabled) {
    const family = parseNamedAmounts(state.familyGifts.items, 'label', {
      maxLength: MAX_FAMILY_LABEL_LENGTH, tooLong: MESSAGES.familyLabelTooLong, required: MESSAGES.familyLabelRequired,
    })
    values.familyGifts = family.values
    errors.family = family.errors
    errorCount += family.errorCount
    familyTotal = family.total
  } else {
    values.familyGifts = []
  }

  // Checked after the event fields so a payment error never hides the venue cost.
  const eventValid = Object.keys(errors.event).length === 0
  const venuePaid = parsePaid(state.payments?.venuePaid)
  if ('error' in venuePaid) {
    errors.payments = { venuePaid: venuePaid.error }
    errorCount++
  } else {
    errors.payments = {}
    values.venuePaid = venuePaid.value
  }

  const eventResult = eventValid ? calculateBudget({ ...values, venuePaid: 0, expenses: [], familyGifts: [] }) : null
  // An invalid payment counts as 0 here; its field shows the error instead of a status.
  const rowPayments = { venue: null, expenses: {} }
  if (eventResult) rowPayments.venue = paymentStatus(eventResult.venueCost, venuePaid.value ?? 0)
  for (const e of expenses.values) {
    if (!expenses.errors[e.id]?.amount) rowPayments.expenses[e.id] = paymentStatus(e.amount, e.paid)
  }
  const partials = { eventResult, venueCost: eventResult?.venueCost ?? null, expensesTotal: expenses.total, familyTotal, rowPayments }

  if (errorCount > 0) return { values: null, errors, errorCount, isEmpty: false, ...partials }

  const r = calculateBudget(values)
  const isEmpty = values.invitedGuests === 0 && r.attendingGuests === 0 && r.totalCost === 0 && r.totalIncome === 0 && r.payments.totalPaid === 0
  return { values, errors, errorCount, isEmpty, ...partials }
}

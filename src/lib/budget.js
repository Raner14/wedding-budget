/**
 * Pure wedding-budget calculations. No React, no DOM, no I/O.
 *
 * PRECONDITION: every numeric input is an already-validated, non-negative
 * integer (whole shekels / whole guests / whole percent). Validation lives in
 * `validation.js`; this module never guesses or repairs input.
 *
 * Rounding rules (documented in the architecture, enforced by tests):
 *  R1  baseGuests = round(invited × rate / 100), half rounds up.
 *  R3  scenario-adjusted reserve overrides round to whole shekels (half up).
 *  R4  all sums/products are exact integers — no intermediate rounding.
 *  R6  breakEvenGift: the MINIMUM whole-shekel average gift that yields balance ≥ 0.
 *  R7  breakEvenMealPrice: the MAXIMUM whole-shekel regular meal price that keeps balance ≥ 0.
 *
 * Floating point: products are always computed before dividing
 * (`a * b / 100`, never `a * (b / 100)`), so halves such as 1.5 are exact before rounding.
 *
 * ── Reserve guests (assumptions) ──────────────────────────────────────────────
 * `reserveAvailable` reserve places are kept by the venue. `reserveGuests` of them
 * are expected to come IN ADDITION to the attendance estimate (validation keeps
 * reserveGuests ≤ reserveAvailable). They add to attendance and to gift income.
 *
 * Only reserve guests who actually come are paid for. They first fill guaranteed
 * (minimum) meals that are already paid but unused — never charged twice; only
 * the rest is billed, at the reserve meal price. No reserve guests → no reserve
 * cost and no reserve gifts.
 *
 * `reserveMealPrice` / `reserveGift` = null means "same as the regular meal price /
 * the average gift".
 *
 * ── Family gifts ──────────────────────────────────────────────────────────────
 * Fixed income on top of guest gifts (when enabled). They must NOT be part of the
 * average guest gift; the UI says so. Scenario sliders do not change them.
 *
 * ── Payments (deposits) ───────────────────────────────────────────────────────
 * `venuePaid` and each expense's `paid` are CUMULATIVE cash already paid toward costs that
 * are already counted in `totalCost`. They are never costs themselves: they do not change
 * the total cost, income, balance, break-even values or any venue/reserve calculation.
 * Missing payments are 0. A payment larger than its (possibly recalculated) cost is kept
 * as recorded and reported as an overpayment of THAT obligation; it is not credited
 * against other obligations. Hence, per obligation and in total:
 *   remainingToPay − overpaid = totalCost − totalPaid
 * and with no overpayment, remainingToPay = totalCost − totalPaid exactly.
 */

/**
 * @typedef {Object} Expense
 * @property {string} id
 * @property {string} name
 * @property {number} amount   Whole shekels, ≥ 0.
 * @property {number} [paid]   Cumulative amount already paid (₪, ≥ 0). Missing = 0.
 */

/**
 * @typedef {Object} BudgetValues
 * @property {number} invitedGuests
 * @property {number} attendanceRate      Percent, 0–100.
 * @property {number} mealPrice           Regular meal price (₪, VAT inclusive).
 * @property {number} minimumMeals        Guaranteed minimum regular meals (0 = none).
 * @property {number} averageGift         Average gift per attending guest (₪).
 * @property {number} reserveAvailable    Reserve places kept by the venue.
 * @property {number} reserveGuests       Extra guests expected to come (≤ reserveAvailable).
 * @property {number|null} reserveMealPrice  null = same as mealPrice.
 * @property {number|null} reserveGift       null = same as averageGift.
 * @property {boolean} familyGiftsEnabled
 * @property {{id: string, label: string, amount: number}[]} familyGifts
 * @property {Expense[]} expenses         Additional (non-venue) expenses.
 * @property {number} [venuePaid]         Cumulative amount already paid to the venue (₪). Missing = 0.
 */

/**
 * @typedef {{status: 'ok', value: number}
 *   | {status: 'impossible', shortfall: number}
 *   | {status: 'not-applicable'}} BreakEvenMealPrice
 */

/**
 * Expected attending guests from the invitation list (R1).
 * @param {number} invitedGuests
 * @param {number} attendanceRate Percent.
 */
export function calculateAttendingGuests(invitedGuests, attendanceRate) {
  return Math.round((invitedGuests * attendanceRate) / 100)
}

/**
 * Venue billing: guaranteed minimum, reserve model and where reserve guests sit.
 * @param {BudgetValues} v
 * @param {number} baseGuests
 */
function calculateVenue(v, baseGuests) {
  const mainMeals = Math.max(baseGuests, v.minimumMeals)
  const spareGuaranteed = mainMeals - baseGuests
  // Reserve guests sit in paid-but-unused guaranteed meals first; only the rest is billed.
  const coveredByGuaranteed = Math.min(v.reserveGuests, spareGuaranteed)
  const reserveMealsBilled = v.reserveGuests - coveredByGuaranteed

  const reserveMealPrice = v.reserveMealPrice ?? v.mealPrice
  const mealsCost = mainMeals * v.mealPrice
  const reserveCost = reserveMealsBilled * reserveMealPrice
  return {
    mainMeals,
    reserveMealsBilled,
    reserveMealPrice,
    coveredByGuaranteed,
    unusedMeals: spareGuaranteed - coveredByGuaranteed,
    mealsCost,
    reserveCost,
    venueCost: mealsCost + reserveCost,
  }
}

/**
 * The highest whole-shekel regular meal price that still breaks even (R7),
 * holding everything else fixed.
 *
 * @param {{ income: number, fixedCosts: number, mealUnits: number }} parts
 *   income: all expected income; fixedCosts: costs that do not depend on the regular
 *   meal price; mealUnits: meals billed at the regular meal price.
 * @returns {BreakEvenMealPrice}
 */
export function calculateBreakEvenMealPrice({ income, fixedCosts, mealUnits }) {
  if (mealUnits === 0) return { status: 'not-applicable' }
  const available = income - fixedCosts
  if (available < 0) return { status: 'impossible', shortfall: -available }
  return { status: 'ok', value: Math.floor(available / mealUnits) }
}

/**
 * Payment status of one obligation (the venue or an expense).
 * @param {number} cost  The obligation's current cost.
 * @param {number} paid  Cumulative amount paid toward it (kept as recorded, never clamped).
 */
export function paymentStatus(cost, paid) {
  return { cost, paid, remaining: Math.max(0, cost - paid), overpaid: Math.max(0, paid - cost) }
}

/**
 * Cash already paid toward the wedding's costs (see "Payments" above).
 * @param {BudgetValues} v
 * @param {number} venueCost  The venue cost from `calculateVenue` — never recomputed here.
 */
export function calculatePayments(v, venueCost) {
  const venue = { id: 'venue', name: null, ...paymentStatus(venueCost, v.venuePaid ?? 0) }
  const items = [venue, ...v.expenses.map((e) => ({ id: e.id, name: e.name, ...paymentStatus(e.amount, e.paid ?? 0) }))]
  const sum = (key) => items.reduce((total, item) => total + item[key], 0)
  const totalCost = sum('cost')
  const remainingToPay = sum('remaining')
  return {
    venue,
    totalPaid: sum('paid'),
    remainingToPay,
    overpaid: sum('overpaid'),
    /** Obligations paid beyond their current cost, in display order (venue first). */
    overpaidItems: items.filter((item) => item.overpaid > 0),
    /** Share of the total cost already covered, 0–1; null when there is no cost. */
    paidShare: totalCost > 0 ? (totalCost - remainingToPay) / totalCost : null,
  }
}

/**
 * Full budget calculation.
 * @param {BudgetValues} v
 */
export function calculateBudget(v) {
  const baseGuests = calculateAttendingGuests(v.invitedGuests, v.attendanceRate)
  const reserveGuests = v.reserveGuests
  const attendingGuests = baseGuests + reserveGuests
  const venue = calculateVenue(v, baseGuests)

  const additionalCost = v.expenses.reduce((sum, e) => sum + e.amount, 0)
  const totalCost = venue.venueCost + additionalCost

  const reserveGift = v.reserveGift ?? v.averageGift
  const reserveGiftIncome = reserveGuests * reserveGift
  const guestGiftIncome = baseGuests * v.averageGift + reserveGiftIncome
  const familyGiftIncome = v.familyGiftsEnabled ? v.familyGifts.reduce((sum, g) => sum + g.amount, 0) : 0
  const totalIncome = guestGiftIncome + familyGiftIncome
  const balance = totalIncome - totalCost

  // R6 — solve for the AVERAGE GIFT input. Reserve guests give the same gift unless
  // their gift is overridden, in which case their gifts are a fixed amount.
  const followsAverage = v.reserveGift === null
  const payingGuests = followsAverage ? attendingGuests : baseGuests
  const stillNeeded = totalCost - familyGiftIncome - (followsAverage ? 0 : reserveGuests * reserveGift)
  const breakEvenGift = attendingGuests === 0 || payingGuests === 0 ? null : Math.max(0, Math.ceil(stillNeeded / payingGuests))

  // R7 — solve for the regular meal price; reserve meals follow it unless overridden.
  const reserveFollowsMeal = v.reserveMealPrice === null
  const breakEvenMealPrice = calculateBreakEvenMealPrice({
    income: totalIncome,
    fixedCosts: additionalCost + (reserveFollowsMeal ? 0 : venue.reserveCost),
    mealUnits: venue.mainMeals + (reserveFollowsMeal ? venue.reserveMealsBilled : 0),
  })

  return {
    baseGuests,
    reserveGuests,
    attendingGuests,
    ...venue,
    additionalCost,
    totalCost,
    reserveGift,
    reserveGiftIncome,
    /** What the reserve guests change in the balance: their gifts minus the meals billed for them. */
    reserveNetImpact: reserveGiftIncome - venue.reserveCost,
    guestGiftIncome,
    familyGiftIncome,
    totalIncome,
    balance,
    balanceStatus: balance > 0 ? 'profit' : balance < 0 ? 'loss' : 'even',
    costPerAttendee: attendingGuests > 0 ? totalCost / attendingGuests : null,
    breakEvenGift,
    breakEvenMealPrice,
    payments: calculatePayments(v, venue.venueCost),
  }
}

/**
 * An explicit reserve override follows a scenario change of its base value by the SAME
 * PERCENTAGE: reserve × scenario / base, rounded to whole shekels, half up (R3).
 * Multiplies before dividing so halves are exact. With a base of 0 there is no percentage,
 * so the override moves by the same shekel difference instead (never below 0).
 * null ("same as …") stays null and simply follows its base.
 *
 * @param {number|null} override  Reserve meal price / reserve gift override.
 * @param {number} base           The entered regular value.
 * @param {number} scenario       The simulated regular value.
 */
export function followProportionally(override, base, scenario) {
  if (override === null) return null
  if (scenario === base) return override
  if (base === 0) return Math.max(0, override + scenario)
  return Math.round((override * scenario) / base)
}

/**
 * @typedef {Object} ScenarioValues
 * @property {number} mealPrice       Simulated regular meal price (₪). Reserve meal price override follows proportionally.
 * @property {number} attendanceRate  Replaces the base attendance rate (percent).
 * @property {number} averageGift     Simulated average gift (₪). Reserve gift override follows proportionally.
 */

/**
 * Returns a NEW values object for a what-if scenario. The input is not mutated.
 * Reserve guests, family gifts, expenses, payments and the guaranteed minimum are not changed by scenarios.
 *
 * @param {BudgetValues} values
 * @param {ScenarioValues} scenario  Whole, non-negative numbers.
 * @returns {BudgetValues}
 */
export function applyScenario(values, { mealPrice, attendanceRate, averageGift }) {
  return {
    ...values,
    mealPrice,
    reserveMealPrice: followProportionally(values.reserveMealPrice, values.mealPrice, mealPrice),
    attendanceRate,
    averageGift,
    reserveGift: followProportionally(values.reserveGift, values.averageGift, averageGift),
  }
}

/**
 * Practical slider range anchored on the ENTERED value (not the simulated one, so the
 * range never jumps while dragging): about −50% … +50%, rounded to tens, at least ±₪50.
 * Values outside the range can still be typed in the numeric field.
 */
export function moneyRange(base, emptyMax) {
  if (base === 0) return { min: 0, max: emptyMax }
  const min = Math.max(0, Math.min(Math.floor((base * 0.5) / 10) * 10, base - 50))
  const max = Math.max(Math.ceil((base * 1.5) / 10) * 10, base + 50)
  return { min, max }
}

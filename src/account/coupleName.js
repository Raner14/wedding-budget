/**
 * "החתונה של רן ועדי": joins the couple's names with the Hebrew "ו" (and "ו-" before a name
 * that does not start with a Hebrew letter, e.g. "Ran ו-Adi").
 */
const HEBREW_LETTER = /^[א-ת]/

export const MAX_NAME_LENGTH = 40

export function cleanName(name) {
  return String(name ?? '').replace(/[\p{Cc}]/gu, '').replace(/\s+/g, ' ').trim().slice(0, MAX_NAME_LENGTH)
}

export function coupleNames(wedding) {
  const a = cleanName(wedding?.partner1_name)
  const b = cleanName(wedding?.partner2_name)
  if (a && b) return `${a} ${HEBREW_LETTER.test(b) ? 'ו' : 'ו-'}${b}`
  return a || b || ''
}

export function weddingTitle(wedding) {
  const names = coupleNames(wedding)
  return names ? `החתונה של ${names}` : 'החתונה שלנו'
}

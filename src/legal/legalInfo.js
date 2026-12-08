/**
 * The facts the legal pages and the sign-up notice rely on — one place, so they cannot drift apart.
 * Every value here was supplied by the site operator or verified against the code/provider docs
 * (see docs/privacy/README.md). Do not add a statement here that has not been verified.
 */
export const LEGAL = {
  /** The database controller (בעל השליטה במאגר) — a private individual, not a registered business. */
  controller: 'Ran Erez',
  contactEmail: 'weddingbudget23@gmail.com',
  /** Date the current texts take effect (ISO), shown as "בתוקף מ־…". */
  effectiveDate: '2026-12-08',
  /** Supabase project region (verified by the operator): eu-west-1, Ireland. */
  supabaseRegion: 'אירלנד (eu-west-1)',
}

export const PRIVACY_PATH = '/privacy'
export const TERMS_PATH = '/terms'

export function formatLegalDate(iso = LEGAL.effectiveDate) {
  const [y, m, d] = iso.split('-')
  return `${Number(d)}.${Number(m)}.${y}`
}

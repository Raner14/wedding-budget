/**
 * Public, build-time configuration. Only PUBLIC values may live here: every VITE_* variable is
 * embedded in the JavaScript bundle. Accounts are enabled only when explicitly switched on AND
 * fully configured; otherwise the site is the original guest-only calculator.
 */
const env = import.meta.env ?? {}

export const SUPABASE_URL = (env.VITE_SUPABASE_URL ?? '').trim()
export const SUPABASE_PUBLISHABLE_KEY = (env.VITE_SUPABASE_PUBLISHABLE_KEY ?? env.VITE_SUPABASE_ANON_KEY ?? '').trim()

export const accountsEnabled =
  env.VITE_ACCOUNTS_ENABLED === 'true' && /^https?:\/\/[^\s]+$/.test(SUPABASE_URL) && SUPABASE_PUBLISHABLE_KEY !== ''

import { execSync } from 'node:child_process'

/** Reads the local stack's URL and keys from the Supabase CLI (local demo keys, never cloud). */
export default function setup({ provide }) {
  let status
  try {
    status = JSON.parse(execSync('npx supabase status -o json', { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }))
  } catch {
    throw new Error('Local Supabase is not running. Start it with: npm run db:start')
  }
  const url = status.API_URL
  if (!/^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(url)) throw new Error(`Refusing to run integration tests against ${url}`)
  provide('supabase', {
    url,
    publishableKey: status.PUBLISHABLE_KEY ?? status.ANON_KEY,
    secretKey: status.SECRET_KEY ?? status.SERVICE_ROLE_KEY,
    mailpitUrl: status.MAILPIT_URL ?? status.INBUCKET_URL,
  })
}

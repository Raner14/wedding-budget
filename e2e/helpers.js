import { execSync } from 'node:child_process'

let cached
/** Local stack details from the Supabase CLI (refuses non-local URLs). */
export function localSupabase() {
  if (cached) return cached
  const status = JSON.parse(execSync('npx supabase status -o json', { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }))
  if (!/^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(status.API_URL)) throw new Error('E2E runs only against the local stack')
  cached = { url: status.API_URL, mailpit: status.MAILPIT_URL ?? status.INBUCKET_URL }
  return cached
}

/** Waits for the newest e-mail to `address` in Mailpit and returns its verification link. */
export async function verificationLink(address) {
  const { mailpit } = localSupabase()
  for (let i = 0; i < 40; i++) {
    const list = await (await fetch(`${mailpit}/api/v1/search?query=${encodeURIComponent(`to:${address}`)}`)).json()
    const message = list.messages?.[0]
    if (message) {
      const full = await (await fetch(`${mailpit}/api/v1/message/${message.ID}`)).json()
      return full.HTML.match(/href="([^"]+verify[^"]+)"/)[1].replaceAll('&amp;', '&')
    }
    await new Promise((r) => setTimeout(r, 500))
  }
  throw new Error(`no e-mail for ${address}`)
}

/** A small valid PNG (64×40, solid rose) for photo uploads. */
export const PNG_SAMPLE = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAEAAAAAoCAIAAADBrGu+AAAAWElEQVR4nO3PwQkAIBDAsJvfj3O5lUP4CEKhA6Rz1v664YIGtKABLWhACxrQgga0oAEtaEALGtCCBrSgAS1oQAsa0IIGtKABLWhACxrQgga0oAEtaEALHruVodUPX3F7pQAAAABJRU5ErkJggg==',
  'base64',
)

/** No horizontal scrolling (the RTL layout fits the viewport). */
export async function expectNoHorizontalOverflow(page, expect) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  expect(overflow).toBeLessThanOrEqual(1)
}

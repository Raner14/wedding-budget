/**
 * Anonymous attacker view of the production API, using only what any visitor has:
 * the public site bundle (project URL + publishable key). Read-only / denied requests only.
 */
const SITE = 'https://wedding-budget-sigma.vercel.app'
const PROJECT = 'https://iwezphvpvtctmgdlccdu.supabase.co'
const html = await (await fetch(SITE)).text()
const scripts = [...html.matchAll(/assets\/[A-Za-z0-9_-]+\.js/g)].map((m) => m[0])
const queue = [...new Set(scripts)]
const seen = new Set()
let key = null
const bundle = []
while (queue.length) {
  const path = queue.shift()
  if (seen.has(path)) continue
  seen.add(path)
  const js = await (await fetch(`${SITE}/${path}`)).text()
  bundle.push(js)
  key ??= js.match(/sb_publishable_[A-Za-z0-9_-]+/)?.[0] ?? null
  for (const m of js.matchAll(/assets\/[A-Za-z0-9_-]+\.js/g)) if (!seen.has(m[0])) queue.push(m[0])
  for (const m of js.matchAll(/["'`]\.\/([A-Za-z0-9_-]+\.js)["'`]/g)) if (!seen.has(`assets/${m[1]}`)) queue.push(`assets/${m[1]}`)
}
const all = bundle.join('\n')
const results = []
const check = (name, ok, detail = '') => results.push(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`)

check('bundle files scanned', seen.size > 3, `${seen.size} files`)
check('publishable key present (public by design)', Boolean(key))
check('no secret key in bundle', !/sb_secret_[A-Za-z0-9_-]{10,}/.test(all))
const jwts = [...all.matchAll(/eyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/g)].map((m) => JSON.parse(Buffer.from(m[0].split('.')[1], 'base64url')).role)
check('no privileged JWT in bundle', !jwts.some((r) => r && r !== 'anon'), jwts.join(',') || 'none')
check('no local development URL in bundle', !all.includes('127.0.0.1:54321'))
check('production project URL in bundle', all.includes(PROJECT))

const h = { apikey: key, authorization: `Bearer ${key}`, 'content-type': 'application/json' }
for (const table of ['weddings', 'wedding_members', 'wedding_documents']) {
  const r = await fetch(`${PROJECT}/rest/v1/${table}?select=*`, { headers: h })
  const body = await r.text()
  check(`anon cannot read ${table}`, r.status === 401 || r.status === 403 || body === '[]', `${r.status} ${body.slice(0, 80)}`)
}
const ins = await fetch(`${PROJECT}/rest/v1/weddings`, { method: 'POST', headers: h, body: JSON.stringify({ owner_id: '00000000-0000-0000-0000-000000000000' }) })
check('anon cannot insert', ins.status >= 400, String(ins.status))
const rpc = await fetch(`${PROJECT}/rest/v1/rpc/save_wedding_document`, { method: 'POST', headers: h, body: JSON.stringify({ p_wedding_id: '00000000-0000-0000-0000-000000000000', p_kind: 'budget', p_data: {}, p_schema_version: 3, p_expected_revision: 0, p_keep_backup: false }) })
check('anon cannot call save_wedding_document', rpc.status >= 400, String(rpc.status))
const del = await fetch(`${PROJECT}/rest/v1/rpc/delete_my_account`, { method: 'POST', headers: h, body: '{}' })
check('anon cannot call delete_my_account', del.status >= 400, String(del.status))
const ev = await fetch(`${PROJECT}/rest/v1/rpc/rls_auto_enable`, { method: 'POST', headers: h, body: '{}' })
check('Supabase event-trigger function not callable', ev.status >= 400, String(ev.status))
const pub = await fetch(`${PROJECT}/storage/v1/object/public/couple-photos/x/y.webp`)
check('photo bucket is not public', pub.status >= 400, String(pub.status))
const list = await fetch(`${PROJECT}/storage/v1/object/list/couple-photos`, { method: 'POST', headers: h, body: JSON.stringify({ prefix: '', limit: 10 }) })
const listBody = await list.text()
check('anon cannot list photos', list.status >= 400 || listBody === '[]', `${list.status} ${listBody.slice(0, 60)}`)
const up = await fetch(`${PROJECT}/storage/v1/object/couple-photos/00000000-0000-0000-0000-000000000000/11111111-1111-1111-1111-111111111111.webp`, { method: 'POST', headers: { ...h, 'content-type': 'image/webp' }, body: new Uint8Array([1, 2, 3]) })
check('anon cannot upload photos', up.status >= 400, String(up.status))
const settings = await (await fetch(`${PROJECT}/auth/v1/settings`, { headers: { apikey: key } })).json()
check('email sign-up enabled, autoconfirm OFF (verification required)', settings.external?.email === true && settings.mailer_autoconfirm === false, `email=${settings.external?.email} autoconfirm=${settings.mailer_autoconfirm} signup_disabled=${settings.disable_signup}`)
check('anonymous sign-ins disabled', settings.external?.anonymous_users !== true)

console.log(results.join('\n'))
if (results.some((r) => r.startsWith('FAIL'))) process.exit(1)

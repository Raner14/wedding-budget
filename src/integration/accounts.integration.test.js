/**
 * End-to-end checks against the real local Supabase stack: auth with e-mail verification,
 * Row Level Security, private Storage, conditional saves and conflicts between two devices.
 * Uses the app's own runtime (src/account/runtime.js) — the same code the browser runs.
 */
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest'
import { createClient } from '@supabase/supabase-js'
import { createRuntime } from '../account/runtime.js'
import { createSyncEngine } from '../data/syncEngine.js'
import { emptyDoc } from '../data/docs.js'

const cfg = inject('supabase')
const ORIGIN = 'http://localhost:5173'
const PASSWORD = 'integration123'
const run = Date.now().toString(36)
const email = (name) => `${name}-${run}@example.test`

// Only test setup uses the local secret key (to create confirmed users quickly). Never in the app.
const admin = createClient(cfg.url, cfg.secretKey, { auth: { persistSession: false, autoRefreshToken: false } })
const createdUserIds = []

async function createConfirmedUser(name, partner1 = 'רן', partner2 = 'עדי') {
  const { data, error } = await admin.auth.admin.createUser({
    email: email(name), password: PASSWORD, email_confirm: true, user_metadata: { partner1_name: partner1, partner2_name: partner2 },
  })
  if (error) throw error
  createdUserIds.push(data.user.id)
  return data.user
}

/** A separate "device": its own client, session and storage. */
async function device(name) {
  const rt = createRuntime({ url: cfg.url, key: cfg.publishableKey, origin: ORIGIN })
  await rt.auth.signIn({ email: email(name), password: PASSWORD })
  const wedding = await rt.api.fetchWedding()
  return { rt, wedding }
}

const memoryStorage = () => {
  const map = new Map()
  return { getItem: (k) => map.get(k) ?? null, setItem: (k, v) => map.set(k, String(v)), removeItem: (k) => map.delete(k), clear: () => map.clear() }
}

const withEvent = (patch) => ({ ...emptyDoc('budget'), event: { ...emptyDoc('budget').event, ...patch } })
const webp = () => new Blob([new Uint8Array([82, 73, 70, 70, 26, 0, 0, 0, 87, 69, 66, 80, 86, 80, 56, 76, 13, 0, 0, 0, 47, 0, 0, 0, 16, 7, 16, 17, 17, 136, 136, 254, 7, 0])], { type: 'image/webp' })

beforeAll(async () => {
  // The sync engine caches in localStorage; Node has none.
  globalThis.localStorage = memoryStorage()
  await createConfirmedUser('alice', 'רן', 'עדי')
  await createConfirmedUser('bob', 'דנה', 'יואב')
})

afterAll(async () => {
  for (const id of createdUserIds) await admin.auth.admin.deleteUser(id).catch(() => {})
})

describe('sign-up with e-mail verification (Mailpit)', () => {
  it('requires verification, then creates the couple\'s wedding from the sign-up names', async () => {
    const rt = createRuntime({ url: cfg.url, key: cfg.publishableKey, origin: ORIGIN })
    const address = email('newcouple')
    const { needsConfirmation } = await rt.auth.signUp({ email: address, password: PASSWORD, partner1: 'נועה', partner2: 'איתי' })
    expect(needsConfirmation).toBe(true)
    await expect(rt.auth.signIn({ email: address, password: PASSWORD })).rejects.toMatchObject({ code: 'email_not_confirmed' })

    // Find the confirmation e-mail and follow its link like a browser would.
    let message = null
    for (let i = 0; i < 20 && !message; i++) {
      const list = await (await fetch(`${cfg.mailpitUrl}/api/v1/search?query=${encodeURIComponent(`to:${address}`)}`)).json()
      message = list.messages?.[0] ?? null
      if (!message) await new Promise((r) => setTimeout(r, 500))
    }
    expect(message).not.toBeNull()
    const full = await (await fetch(`${cfg.mailpitUrl}/api/v1/message/${message.ID}`)).json()
    const link = full.HTML.match(/href="([^"]+verify[^"]+)"/)[1].replaceAll('&amp;', '&')
    const verify = await fetch(link, { redirect: 'manual' })
    const location = new URL(verify.headers.get('location'))
    expect(`${location.origin}${location.pathname}`).toBe(`${ORIGIN}/auth/callback`)
    const code = location.searchParams.get('code')
    expect(code).toBeTruthy()

    // Same "browser" (it holds the PKCE verifier) exchanges the code → signed in.
    const { error } = await rt.client.auth.exchangeCodeForSession(code)
    expect(error).toBeNull()
    const wedding = await rt.api.fetchWedding()
    expect(wedding).toMatchObject({ partner1_name: 'נועה', partner2_name: 'איתי', photo_path: null })
    const user = (await rt.auth.getSession()).user
    createdUserIds.push(user.id)
  })

  it('rejects weak passwords on the server too', async () => {
    const rt = createRuntime({ url: cfg.url, key: cfg.publishableKey, origin: ORIGIN })
    await expect(rt.auth.signUp({ email: email('weak'), password: 'abc', partner1: 'א', partner2: 'ב' })).rejects.toBeTruthy()
  })
})

describe('isolation between accounts (RLS through the real API)', () => {
  let alice
  let bob
  beforeAll(async () => {
    alice = await device('alice')
    bob = await device('bob')
    await alice.rt.api.saveDocument(alice.wedding.id, 'budget', withEvent({ invitedGuests: '300' }), 3, 0, false)
  })

  it('each user sees only their own wedding', async () => {
    expect(alice.wedding.partner1_name).toBe('רן')
    expect(bob.wedding.partner1_name).toBe('דנה')
    expect(alice.wedding.id).not.toBe(bob.wedding.id)
    const { data } = await bob.rt.client.from('weddings').select('id')
    expect(data.map((w) => w.id)).toEqual([bob.wedding.id])
  })

  it('B cannot read, save over or rename A\'s data', async () => {
    await expect(bob.rt.api.fetchDocument(alice.wedding.id, 'budget')).rejects.toMatchObject({ kind: 'client' })
    expect(await bob.rt.api.saveDocument(alice.wedding.id, 'budget', withEvent({ invitedGuests: '1' }), 3, 1, false)).toBeNull()
    await expect(bob.rt.api.updateWedding(alice.wedding.id, { partner1_name: 'hacked' })).rejects.toBeTruthy()
    const mine = await alice.rt.api.fetchDocument(alice.wedding.id, 'budget')
    expect(mine.data.event.invitedGuests).toBe('300')
    expect((await alice.rt.api.fetchWedding()).partner1_name).toBe('רן')
  })

  it('B cannot delete or insert rows directly', async () => {
    const del = await bob.rt.client.from('wedding_documents').delete().eq('wedding_id', alice.wedding.id)
    expect(del.error).toBeTruthy()
    const ins = await bob.rt.client.from('wedding_members').insert({ wedding_id: alice.wedding.id, user_id: (await bob.rt.auth.getSession()).user.id, role: 'editor' })
    expect(ins.error).toBeTruthy()
  })

  it('anonymous visitors (public key, no session) get nothing', async () => {
    const anon = createClient(cfg.url, cfg.publishableKey, { auth: { persistSession: false } })
    const weddings = await anon.from('weddings').select('*')
    expect(weddings.data ?? []).toEqual([])
    const rpc = await anon.rpc('save_wedding_document', { p_wedding_id: alice.wedding.id, p_kind: 'budget', p_data: {}, p_schema_version: 3, p_expected_revision: 1, p_keep_backup: false })
    expect(rpc.error).toBeTruthy()
  })
})

describe('private couple photos (Storage)', () => {
  let alice
  let bob
  beforeAll(async () => {
    alice = await device('alice')
    bob = await device('bob')
  })

  it('uploads, serves via a signed URL, and replaces (deleting the old file)', async () => {
    const first = await alice.rt.api.replacePhoto(alice.wedding, { blob: webp(), type: 'image/webp', ext: 'webp' })
    expect(first.photo_path.startsWith(`${alice.wedding.id}/`)).toBe(true)
    const url = await alice.rt.api.signedPhotoUrl(first.photo_path)
    expect((await fetch(url)).status).toBe(200)

    const second = await alice.rt.api.replacePhoto(first, { blob: webp(), type: 'image/webp', ext: 'webp' })
    const files = await alice.rt.client.storage.from('couple-photos').list(alice.wedding.id)
    expect(files.data.map((f) => `${alice.wedding.id}/${f.name}`)).toEqual([second.photo_path])
    alice.wedding = second
  })

  it('is not public, and B cannot read, list, overwrite or upload into A\'s folder', async () => {
    const path = alice.wedding.photo_path
    const publicUrl = `${cfg.url}/storage/v1/object/public/couple-photos/${path}`
    expect((await fetch(publicUrl)).status).toBeGreaterThanOrEqual(400)
    const signed = await bob.rt.client.storage.from('couple-photos').createSignedUrl(path, 60)
    expect(signed.error).toBeTruthy()
    const listed = await bob.rt.client.storage.from('couple-photos').list(alice.wedding.id)
    expect(listed.data ?? []).toEqual([])
    const upload = await bob.rt.client.storage.from('couple-photos').upload(`${alice.wedding.id}/${crypto.randomUUID()}.webp`, webp(), { contentType: 'image/webp' })
    expect(upload.error).toBeTruthy()
    const remove = await bob.rt.client.storage.from('couple-photos').remove([path])
    expect(remove.data ?? []).toEqual([])
    expect((await fetch(await alice.rt.api.signedPhotoUrl(path))).status).toBe(200)
  })

  it('enforces type and size limits on the server', async () => {
    const html = await alice.rt.client.storage.from('couple-photos').upload(`${alice.wedding.id}/${crypto.randomUUID()}.webp`, new Blob(['<script>'], { type: 'text/html' }), { contentType: 'text/html' })
    expect(html.error).toBeTruthy()
    const big = await alice.rt.client.storage.from('couple-photos').upload(`${alice.wedding.id}/${crypto.randomUUID()}.webp`, new Blob([new Uint8Array(3 * 1024 * 1024)], { type: 'image/webp' }), { contentType: 'image/webp' })
    expect(big.error).toBeTruthy()
    const badName = await alice.rt.client.storage.from('couple-photos').upload(`${alice.wedding.id}/evil.svg`, webp(), { contentType: 'image/webp' })
    expect(badName.error).toBeTruthy()
  })
})

describe('two devices of the same couple', () => {
  it('merges non-overlapping edits and stops on a real conflict until resolved', async () => {
    await createConfirmedUser('twodev')
    const phone = await device('twodev')
    const laptop = await device('twodev')
    const wid = phone.wedding.id
    const engine = (d, userId) => createSyncEngine({ kind: 'budget', userId, weddingId: wid, api: d.rt.api, win: null })
    const e1 = engine(phone, 'phone')
    const e2 = engine(laptop, 'laptop')
    await e1.start()
    await e2.start()

    e1.update(withEvent({ mealPrice: '300', averageGift: '400' }))
    expect(await e1.flush()).toBe(true)
    await e2.retry()
    expect(e2.getSnapshot().doc.event.mealPrice).toBe('300')

    // Different fields on each device → both kept.
    e1.update(withEvent({ mealPrice: '350', averageGift: '400' }))
    expect(await e1.flush()).toBe(true)
    e2.update(withEvent({ mealPrice: '300', averageGift: '450' }))
    expect(await e2.flush()).toBe(true)
    const merged = await phone.rt.api.fetchDocument(wid, 'budget')
    expect(merged.data.event).toMatchObject({ mealPrice: '350', averageGift: '450' })

    // Same field on both → conflict, nothing overwritten.
    await e1.retry()
    e1.update(withEvent({ mealPrice: '360', averageGift: '450' }))
    expect(await e1.flush()).toBe(true)
    e2.update(withEvent({ mealPrice: '370', averageGift: '450' }))
    expect(await e2.flush()).toBe(false)
    expect(e2.getSnapshot().status).toBe('conflict')
    expect((await phone.rt.api.fetchDocument(wid, 'budget')).data.event.mealPrice).toBe('360')

    await e2.resolveConflict({ 'event.mealPrice': 'local' })
    expect(await e2.flush()).toBe(true)
    expect((await phone.rt.api.fetchDocument(wid, 'budget')).data.event.mealPrice).toBe('370')
    e1.stop()
    e2.stop()
  })
})

describe('payment tracking in the cloud document', () => {
  const withPayments = ({ photographer = '', dj = '', venue = '' }) => ({
    ...withEvent({ invitedGuests: '200', attendanceRate: '100', mealPrice: '350' }),
    expenses: [
      { id: 'photographer', name: 'צלם', amount: '13,000', paid: photographer },
      { id: 'dj', name: 'די-ג׳יי', amount: '6,000', paid: dj },
    ],
    payments: { venuePaid: venue },
  })

  it('stores payments in the existing document (version 4), private to the couple, synced and conflict-checked', async () => {
    await createConfirmedUser('payer')
    await createConfirmedUser('stranger')
    const phone = await device('payer')
    const laptop = await device('payer')
    const stranger = await device('stranger')
    const wid = phone.wedding.id
    const engine = (d, userId) => createSyncEngine({ kind: 'budget', userId, weddingId: wid, api: d.rt.api, win: null })
    const e1 = engine(phone, 'pay-phone')
    const e2 = engine(laptop, 'pay-laptop')
    await e1.start()
    await e2.start()

    e1.update(withPayments({}))
    expect(await e1.flush()).toBe(true)
    await e2.retry()

    // Different payments on each device → both kept.
    e1.update(withPayments({ photographer: '3,000' }))
    expect(await e1.flush()).toBe(true)
    e2.update(withPayments({ dj: '1,000', venue: '20,000' }))
    expect(await e2.flush()).toBe(true)
    const row = await phone.rt.api.fetchDocument(wid, 'budget')
    expect(row.data).toEqual(withPayments({ photographer: '3,000', dj: '1,000', venue: '20,000' }))
    const { data: meta } = await phone.rt.client.from('wedding_documents').select('schema_version').eq('wedding_id', wid).eq('kind', 'budget').single()
    expect(meta.schema_version).toBe(4)

    // The same payment changed on both → conflict; nothing is overwritten.
    await e1.retry()
    e1.update(withPayments({ photographer: '5,000', dj: '1,000', venue: '20,000' }))
    expect(await e1.flush()).toBe(true)
    e2.update(withPayments({ photographer: '4,000', dj: '1,000', venue: '20,000' }))
    expect(await e2.flush()).toBe(false)
    expect(e2.getSnapshot().conflict.conflicts.map((c) => c.id)).toEqual(['expenses:photographer.paid'])
    expect((await phone.rt.api.fetchDocument(wid, 'budget')).data.expenses[0].paid).toBe('5,000')

    // Another account cannot read or overwrite the payments.
    await expect(stranger.rt.api.fetchDocument(wid, 'budget')).rejects.toMatchObject({ kind: 'client' })
    const before = await phone.rt.api.fetchDocument(wid, 'budget')
    expect(await stranger.rt.api.saveDocument(wid, 'budget', withPayments({ venue: '1' }), 4, before.revision, false)).toBeNull()
    expect((await phone.rt.api.fetchDocument(wid, 'budget')).data.payments.venuePaid).toBe('20,000')
    e1.stop()
    e2.stop()
  })
})

describe('account deletion', () => {
  it('deletes the user, their documents and their photos — and nothing of anyone else', async () => {
    const user = await createConfirmedUser('leaving')
    const d = await device('leaving')
    await d.rt.api.saveDocument(d.wedding.id, 'tasks', { version: 1, tasks: [] }, 1, 0, false)
    const withPhoto = await d.rt.api.replacePhoto(d.wedding, { blob: webp(), type: 'image/webp', ext: 'webp' })
    await d.rt.api.deleteAccount(withPhoto)

    const { data } = await admin.auth.admin.getUserById(user.id)
    expect(data.user).toBeNull()
    const docs = await admin.from('wedding_documents').select('wedding_id').eq('wedding_id', d.wedding.id)
    expect(docs.data).toEqual([])
    const files = await admin.storage.from('couple-photos').list(d.wedding.id)
    expect(files.data).toEqual([])
    const others = await admin.from('weddings').select('id')
    expect(others.data.length).toBeGreaterThanOrEqual(2)
  })
})

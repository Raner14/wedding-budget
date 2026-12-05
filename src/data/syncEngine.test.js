import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { accountCacheKey, createSyncEngine, DEBOUNCE_MS, MAX_WAIT_MS } from './syncEngine.js'
import { emptyDoc } from './docs.js'
import { createFakeCloud } from '../test/fakeCloud.js'

const USER = 'user-1'
const WID = 'wedding-1'

const withEvent = (doc, patch) => ({ ...doc, event: { ...doc.event, ...patch } })
const tasksDoc = (...titles) => ({ version: 1, tasks: titles.map((title, i) => ({ id: `t${i}`, title, done: false })) })

let cloud
const engines = []
function device({ kind = 'budget', userId = USER } = {}) {
  const engine = createSyncEngine({ kind, userId, weddingId: WID, api: cloud.api, win: null })
  engines.push(engine)
  return engine
}
const flushAsync = () => vi.advanceTimersByTimeAsync(10)

beforeEach(() => {
  vi.useFakeTimers()
  cloud = createFakeCloud()
})
afterEach(() => {
  engines.splice(0).forEach((e) => e.stop())
  vi.useRealTimers()
})

describe('sync engine — loading', () => {
  it('first sign-in with an empty cloud: ready with an empty document, nothing saved', async () => {
    const e = device()
    await e.start()
    const s = e.getSnapshot()
    expect(s.phase).toBe('ready')
    expect(s.remoteEmpty).toBe(true)
    expect(s.doc).toEqual(emptyDoc('budget'))
    expect(cloud.calls.save).toBe(0)
  })

  it('a new device loads the cloud version', async () => {
    const saved = withEvent(emptyDoc('budget'), { invitedGuests: '300' })
    cloud.write(WID, 'budget', saved)
    const e = device()
    await e.start()
    expect(e.getSnapshot().doc).toEqual(saved)
    expect(e.getSnapshot().remoteEmpty).toBe(false)
  })

  it('fails visibly (not silently empty) when the first load fails and there is no cache', async () => {
    cloud.failNext('network')
    const e = device()
    await e.start()
    expect(e.getSnapshot().phase).toBe('failed')
    expect(e.getSnapshot().status).toBe('offline')
    await vi.advanceTimersByTimeAsync(2000) // automatic retry
    expect(e.getSnapshot().phase).toBe('ready')
  })

  it('never overwrites a cloud document it cannot read (newer format)', async () => {
    cloud.write(WID, 'budget', { version: 99, future: true })
    const e = device()
    await e.start()
    expect(e.getSnapshot().status).toBe('unsupported')
    e.update(withEvent(emptyDoc('budget'), { invitedGuests: '1' }))
    await vi.advanceTimersByTimeAsync(MAX_WAIT_MS * 2)
    expect(cloud.calls.save).toBe(0)
    expect(cloud.row(WID, 'budget').data).toEqual({ version: 99, future: true })
  })
})

describe('sync engine — saving', () => {
  it('debounces edits and saves once with the current revision', async () => {
    const e = device()
    await e.start()
    const doc = withEvent(emptyDoc('budget'), { invitedGuests: '300' })
    e.update(doc)
    expect(e.getSnapshot().status).toBe('saving')
    expect(e.getSnapshot().dirty).toBe(true)
    await vi.advanceTimersByTimeAsync(DEBOUNCE_MS - 100)
    expect(cloud.calls.save).toBe(0)
    await vi.advanceTimersByTimeAsync(200)
    expect(cloud.calls.save).toBe(1)
    expect(cloud.row(WID, 'budget')).toMatchObject({ data: doc, revision: 1 })
    expect(e.getSnapshot()).toMatchObject({ status: 'saved', dirty: false })
  })

  it('saves at least every MAX_WAIT_MS during continuous typing', async () => {
    const e = device()
    await e.start()
    for (let i = 1; i <= 6; i++) {
      e.update(withEvent(emptyDoc('budget'), { invitedGuests: String(i) }))
      await vi.advanceTimersByTimeAsync(1000)
    }
    expect(cloud.calls.save).toBeGreaterThanOrEqual(1)
  })

  it('does not save when nothing changed', async () => {
    const e = device()
    await e.start()
    e.update(emptyDoc('budget'))
    await vi.advanceTimersByTimeAsync(MAX_WAIT_MS * 2)
    expect(cloud.calls.save).toBe(0)
  })

  it('unsaved edits survive a refresh and are saved after it', async () => {
    const first = device()
    await first.start()
    const doc = withEvent(emptyDoc('budget'), { mealPrice: '350' })
    first.update(doc)
    first.stop() // closed before the debounce fired
    expect(cloud.calls.save).toBe(0)
    expect(JSON.parse(localStorage.getItem(accountCacheKey(USER, 'budget'))).dirty).toBe(true)

    const second = device()
    expect(second.getSnapshot()).toMatchObject({ phase: 'ready', dirty: true, doc })
    await second.start()
    await flushAsync()
    expect(cloud.row(WID, 'budget').data).toEqual(doc)
    expect(second.getSnapshot().dirty).toBe(false)
  })

  it('retries network failures with backoff and reports "offline" meanwhile', async () => {
    const e = device()
    await e.start()
    cloud.failNext('network', 2)
    e.update(withEvent(emptyDoc('budget'), { averageGift: '500' }))
    await vi.advanceTimersByTimeAsync(DEBOUNCE_MS)
    expect(e.getSnapshot().status).toBe('offline')
    await vi.advanceTimersByTimeAsync(2000)
    expect(e.getSnapshot().status).toBe('offline')
    await vi.advanceTimersByTimeAsync(4000)
    expect(e.getSnapshot().status).toBe('saved')
    expect(cloud.row(WID, 'budget').data.event.averageGift).toBe('500')
  })

  it('does not auto-retry a rejected request (client error), but a manual retry works', async () => {
    const e = device()
    await e.start()
    cloud.failNext('client')
    e.update(withEvent(emptyDoc('budget'), { averageGift: '500' }))
    await vi.advanceTimersByTimeAsync(DEBOUNCE_MS)
    expect(e.getSnapshot().status).toBe('error')
    await vi.advanceTimersByTimeAsync(60_000)
    expect(cloud.calls.save).toBe(1)
    await e.retry()
    expect(e.getSnapshot().status).toBe('saved')
  })

  it('flush reports whether everything reached the cloud', async () => {
    const e = device()
    await e.start()
    e.update(withEvent(emptyDoc('budget'), { averageGift: '1' }))
    cloud.failNext('network', 10)
    expect(await e.flush()).toBe(false)
    expect(e.getSnapshot().hasUnsavedChanges).toBe(true)
  })

  it('flush resolves true once the save went through', async () => {
    const e = device()
    await e.start()
    e.update(withEvent(emptyDoc('budget'), { averageGift: '2' }))
    expect(await e.flush()).toBe(true)
    expect(cloud.row(WID, 'budget').data.event.averageGift).toBe('2')
  })

  it('keeps the cache while there are unsaved changes', async () => {
    const e = device()
    await e.start()
    e.update(withEvent(emptyDoc('budget'), { averageGift: '1' }))
    expect(e.clearCacheIfSaved()).toBe(false)
    expect(localStorage.getItem(accountCacheKey(USER, 'budget'))).not.toBeNull()
    await vi.advanceTimersByTimeAsync(DEBOUNCE_MS)
    expect(e.clearCacheIfSaved()).toBe(true)
    expect(localStorage.getItem(accountCacheKey(USER, 'budget'))).toBeNull()
  })

  it('keeps separate caches per account', async () => {
    const a = device({ userId: 'a' })
    await a.start()
    a.update(withEvent(emptyDoc('budget'), { invitedGuests: '111' }))
    expect(localStorage.getItem(accountCacheKey('b', 'budget'))).toBeNull()
  })
})

describe('sync engine — recovery', () => {
  it('coming back online saves pending edits even when the status was not "offline"', async () => {
    const e = device()
    await e.start()
    cloud.failNext('client') // a failure that does not auto-retry
    e.update(withEvent(emptyDoc('budget'), { invitedGuests: '190' }))
    await vi.advanceTimersByTimeAsync(DEBOUNCE_MS)
    expect(e.getSnapshot().status).toBe('error')
    e.resume()
    await flushAsync()
    expect(cloud.row(WID, 'budget').data.event.invitedGuests).toBe('190')
    expect(e.getSnapshot()).toMatchObject({ status: 'saved', dirty: false })
  })

  it('a rejected save whose merge leaves nothing to save ends "saved", not "saving"', async () => {
    const start = withEvent(emptyDoc('budget'), { mealPrice: '300' })
    cloud.write(WID, 'budget', start)
    const e = device()
    await e.start()
    const same = withEvent(emptyDoc('budget'), { mealPrice: '320' })
    cloud.write(WID, 'budget', same) // the other device made the very same change
    e.update(same)
    await vi.advanceTimersByTimeAsync(DEBOUNCE_MS)
    await flushAsync()
    expect(e.getSnapshot()).toMatchObject({ status: 'saved', dirty: false })
  })
})

describe('sync engine — concurrent edits', () => {
  it('a stale save is rejected; non-overlapping changes merge and are saved', async () => {
    const start = withEvent(emptyDoc('budget'), { mealPrice: '300', averageGift: '400' })
    cloud.write(WID, 'budget', start)
    const e = device()
    await e.start()
    const remoteListener = vi.fn()
    e.onRemoteChange(remoteListener)

    cloud.write(WID, 'budget', withEvent(start, { averageGift: '450' })) // other device
    e.update(withEvent(start, { mealPrice: '350' }))
    await vi.advanceTimersByTimeAsync(DEBOUNCE_MS)
    await flushAsync()

    expect(cloud.row(WID, 'budget').data.event).toMatchObject({ mealPrice: '350', averageGift: '450' })
    expect(cloud.row(WID, 'budget').revision).toBe(3)
    expect(e.getSnapshot()).toMatchObject({ status: 'saved', dirty: false })
    expect(e.getSnapshot().lastMergedAt).not.toBeNull()
    expect(remoteListener).toHaveBeenCalledWith(expect.objectContaining({ event: expect.objectContaining({ averageGift: '450' }) }))
  })

  it('a real conflict stops saving, keeps both versions, and survives a refresh', async () => {
    const start = withEvent(emptyDoc('budget'), { mealPrice: '300' })
    cloud.write(WID, 'budget', start)
    const e = device()
    await e.start()
    cloud.write(WID, 'budget', withEvent(start, { mealPrice: '320' }))
    e.update(withEvent(start, { mealPrice: '350' }))
    await vi.advanceTimersByTimeAsync(DEBOUNCE_MS)
    await flushAsync()

    const s = e.getSnapshot()
    expect(s.status).toBe('conflict')
    expect(s.conflict.conflicts.map((c) => c.id)).toEqual(['event.mealPrice'])
    expect(s.doc.event.mealPrice).toBe('350') // this device's version is kept…
    expect(cloud.row(WID, 'budget').data.event.mealPrice).toBe('320') // …and so is the other one
    await vi.advanceTimersByTimeAsync(MAX_WAIT_MS * 3)
    expect(cloud.row(WID, 'budget').revision).toBe(2) // nothing was saved
    expect(e.clearCacheIfSaved()).toBe(false)

    e.stop()
    const reopened = device()
    expect(reopened.getSnapshot().status).toBe('conflict')
    expect(reopened.getSnapshot().conflict.remote.event.mealPrice).toBe('320')
  })

  it('resolving a conflict saves the chosen values against the newest revision', async () => {
    const start = withEvent(emptyDoc('budget'), { mealPrice: '300', averageGift: '400' })
    cloud.write(WID, 'budget', start)
    const e = device()
    await e.start()
    cloud.write(WID, 'budget', withEvent(start, { mealPrice: '320', averageGift: '420' }))
    e.update(withEvent(start, { mealPrice: '350', averageGift: '450' }))
    await vi.advanceTimersByTimeAsync(DEBOUNCE_MS)
    await flushAsync()
    expect(() => e.resolveConflict({ 'event.mealPrice': 'remote' })).toThrow()
    await e.resolveConflict({ 'event.mealPrice': 'remote', 'event.averageGift': 'local' })
    expect(cloud.row(WID, 'budget').data.event).toMatchObject({ mealPrice: '320', averageGift: '450' })
    expect(e.getSnapshot()).toMatchObject({ status: 'saved', conflict: null })
  })

  it('a task deleted here but completed elsewhere is a conflict, not a silent delete', async () => {
    cloud.write(WID, 'tasks', tasksDoc('אולם'))
    const e = device({ kind: 'tasks' })
    await e.start()
    cloud.write(WID, 'tasks', { version: 1, tasks: [{ id: 't0', title: 'אולם', done: true }] })
    e.update({ version: 1, tasks: [] })
    await vi.advanceTimersByTimeAsync(DEBOUNCE_MS)
    await flushAsync()
    expect(e.getSnapshot().conflict.conflicts.map((c) => c.id)).toEqual(['tasks:t0'])
    expect(cloud.row(WID, 'tasks').data.tasks).toHaveLength(1)
  })

  it('applies another device\'s changes when there is nothing unsaved here', async () => {
    cloud.write(WID, 'tasks', tasksDoc('אולם'))
    const e = device({ kind: 'tasks' })
    await e.start()
    const listener = vi.fn()
    e.onRemoteChange(listener)
    cloud.write(WID, 'tasks', tasksDoc('אולם', 'צלם'))
    await e.retry()
    expect(e.getSnapshot().doc.tasks).toHaveLength(2)
    expect(listener).toHaveBeenCalled()
  })

  it('refresh checks only the revision when nothing changed', async () => {
    const e = device()
    await e.start()
    vi.advanceTimersByTime(31_000)
    await e.refresh()
    expect(cloud.calls.fetchRevision).toBe(1)
    expect(cloud.calls.fetch).toBe(1)
  })
})

describe('sync engine — explicit replacement (import / restore)', () => {
  it('replaces conditionally, keeps a server backup, and verifies by reading back', async () => {
    const old = withEvent(emptyDoc('budget'), { invitedGuests: '100' })
    cloud.write(WID, 'budget', old)
    const e = device()
    await e.start()
    const next = withEvent(emptyDoc('budget'), { invitedGuests: '200' })
    await e.replaceWith(next, { keepBackup: true })
    expect(cloud.row(WID, 'budget')).toMatchObject({ data: next, backup: old })
    expect(e.getSnapshot()).toMatchObject({ doc: next, dirty: false, status: 'saved' })
  })

  it('refuses to replace data that changed elsewhere meanwhile', async () => {
    const e = device()
    await e.start()
    const other = withEvent(emptyDoc('budget'), { invitedGuests: '999' })
    cloud.write(WID, 'budget', other)
    await expect(e.replaceWith(withEvent(emptyDoc('budget'), { invitedGuests: '1' }))).rejects.toMatchObject({ kind: 'stale' })
    expect(cloud.row(WID, 'budget').data).toEqual(other)
    expect(e.getSnapshot().doc).toEqual(other)
  })
})

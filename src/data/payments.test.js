/**
 * Payment tracking across documents: three-way merge, cloud sync between devices, offline
 * edits, older cloud documents and JSON backups.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { merge3 } from './merge.js'
import { emptyDoc, normalizeBudgetDoc, SCHEMA_VERSION } from './docs.js'
import { accountCacheKey, createSyncEngine, DEBOUNCE_MS, MAX_WAIT_MS } from './syncEngine.js'
import { BACKUP_VERSION, createBackup, parseBackup, summarizeBudget } from './backup.js'
import { describeConflict } from '../account/conflictText.js'
import { createInitialState } from '../lib/budgetState.js'
import { calculateBudget } from '../lib/budget.js'
import { parseBudget } from '../lib/validation.js'
import { createFakeCloud } from '../test/fakeCloud.js'

const USER = 'user-1'
const WID = 'wedding-1'

/** A current-format budget with a photographer, a DJ and a venue payment. */
const budget = ({ venuePaid = '', photographerPaid = '', djPaid = '', mealPrice = '350' } = {}) => {
  const doc = emptyDoc('budget')
  return {
    ...doc,
    event: { ...doc.event, invitedGuests: '200', attendanceRate: '100', mealPrice, averageGift: '500' },
    expenses: [
      { id: 'photographer', name: 'צלם', amount: '13,000', paid: photographerPaid },
      { id: 'dj', name: 'די-ג׳יי', amount: '6,000', paid: djPaid },
    ],
    payments: { venuePaid },
  }
}
const paymentsOf = (doc) => calculateBudget(parseBudget(createInitialState(doc)).values).payments

describe('documents — format', () => {
  it('the budget document is version 4 and carries payments', () => {
    expect(SCHEMA_VERSION.budget).toBe(4)
    expect(emptyDoc('budget')).toMatchObject({ version: 4, payments: { venuePaid: '' } })
    expect(emptyDoc('budget').expenses.every((e) => e.paid === '')).toBe(true)
  })

  it('a version-3 cloud document (saved before payments) normalizes with every value kept and nothing paid', () => {
    const v3 = { version: 3, event: { invitedGuests: '200' }, expenses: [{ id: 'a', name: 'צלם', amount: '13,000' }], familyGifts: { enabled: false, items: [] }, notices: { prepaidReserve: null } }
    const doc = normalizeBudgetDoc(v3)
    expect(doc.version).toBe(4)
    expect(doc.event.invitedGuests).toBe('200')
    expect(doc.expenses).toEqual([{ id: 'a', name: 'צלם', amount: '13,000', paid: '' }])
    expect(doc.payments).toEqual({ venuePaid: '' })
  })
})

describe('merge3 — payments', () => {
  it('combines payments recorded on different expenses (and the venue) on two devices', () => {
    const base = budget()
    const local = budget({ photographerPaid: '3,000' })
    const remote = budget({ djPaid: '1,000', venuePaid: '20,000' })
    const { doc, conflicts } = merge3('budget', base, local, remote)
    expect(conflicts).toEqual([])
    expect(doc.expenses.map((e) => e.paid)).toEqual(['3,000', '1,000'])
    expect(doc.payments.venuePaid).toBe('20,000')
  })

  it('the same expense payment changed differently is a conflict, never a silent overwrite', () => {
    const base = budget({ photographerPaid: '3,000' })
    const { doc, conflicts } = merge3('budget', base, budget({ photographerPaid: '5,000' }), budget({ photographerPaid: '4,000' }))
    expect(conflicts).toEqual([expect.objectContaining({ id: 'expenses:photographer.paid', base: '3,000', local: '5,000', remote: '4,000' })])
    expect(doc.expenses[0].paid).toBe('5,000') // kept until the user decides
    const chosen = merge3('budget', base, budget({ photographerPaid: '5,000' }), budget({ photographerPaid: '4,000' }), { 'expenses:photographer.paid': 'remote' })
    expect(chosen.doc.expenses[0].paid).toBe('4,000')
    expect(describeConflict(conflicts[0])).toEqual({ title: 'הוצאה „צלם” · שולם עד כה', local: '5,000', remote: '4,000' })
  })

  it('the venue payment changed differently is a conflict', () => {
    const { conflicts } = merge3('budget', budget({ venuePaid: '10,000' }), budget({ venuePaid: '20,000' }), budget({ venuePaid: '15,000' }))
    expect(conflicts.map((c) => c.id)).toEqual(['payments.venuePaid'])
    expect(describeConflict(conflicts[0])).toEqual({ title: 'שולם לאולם עד כה', local: '20,000', remote: '15,000' })
  })

  it('a payment on one device and a cost change on another merge (the payment is kept as recorded)', () => {
    const base = budget({ venuePaid: '20,000' })
    const { doc, conflicts } = merge3('budget', base, budget({ venuePaid: '30,000' }), budget({ venuePaid: '20,000', mealPrice: '50' }))
    expect(conflicts).toEqual([])
    expect(doc.event.mealPrice).toBe('50')
    expect(doc.payments.venuePaid).toBe('30,000')
    expect(paymentsOf(doc).venue).toMatchObject({ cost: 10_000, paid: 30_000, overpaid: 20_000, remaining: 0 })
  })
})

describe('sync engine — payments between devices', () => {
  let cloud
  const engines = []
  const device = () => {
    const engine = createSyncEngine({ kind: 'budget', userId: USER, weddingId: WID, api: cloud.api, win: null })
    engines.push(engine)
    return engine
  }
  const settle = async () => {
    await vi.advanceTimersByTimeAsync(DEBOUNCE_MS)
    await vi.advanceTimersByTimeAsync(10)
  }

  beforeEach(() => {
    vi.useFakeTimers()
    cloud = createFakeCloud()
  })
  afterEach(() => {
    engines.splice(0).forEach((e) => e.stop())
    vi.useRealTimers()
  })

  it('saves payments to the cloud as a version-4 document', async () => {
    const e = device()
    await e.start()
    e.update(budget({ photographerPaid: '3,000', venuePaid: '20,000' }))
    await settle()
    expect(cloud.row(WID, 'budget').data).toEqual(budget({ photographerPaid: '3,000', venuePaid: '20,000' }))
    expect(paymentsOf(cloud.row(WID, 'budget').data).totalPaid).toBe(23_000)
  })

  it('a phone and a laptop record payments on different expenses at the same time: both are kept', async () => {
    cloud.write(WID, 'budget', budget())
    const phone = device()
    await phone.start()
    // The laptop saved the DJ payment while the phone was recording the photographer's.
    cloud.write(WID, 'budget', budget({ djPaid: '1,000' }))
    phone.update(budget({ photographerPaid: '3,000' }))
    await settle()
    await vi.advanceTimersByTimeAsync(10)
    expect(phone.getSnapshot().status).toBe('saved')
    expect(cloud.row(WID, 'budget').data.expenses.map((x) => x.paid)).toEqual(['3,000', '1,000'])
  })

  it('both devices change the same payment differently: conflict, nothing overwritten', async () => {
    cloud.write(WID, 'budget', budget({ photographerPaid: '3,000' }))
    const phone = device()
    await phone.start()
    cloud.write(WID, 'budget', budget({ photographerPaid: '4,000' }))
    phone.update(budget({ photographerPaid: '5,000' }))
    await settle()
    expect(phone.getSnapshot().status).toBe('conflict')
    expect(phone.getSnapshot().conflict.conflicts.map((c) => c.id)).toEqual(['expenses:photographer.paid'])
    await vi.advanceTimersByTimeAsync(MAX_WAIT_MS * 3)
    expect(cloud.row(WID, 'budget').data.expenses[0].paid).toBe('4,000')
    expect(phone.getSnapshot().doc.expenses[0].paid).toBe('5,000')

    await phone.resolveConflict({ 'expenses:photographer.paid': 'local' })
    await vi.advanceTimersByTimeAsync(10)
    expect(cloud.row(WID, 'budget').data.expenses[0].paid).toBe('5,000')
  })

  it('a payment recorded offline survives a refresh and is saved when the network returns', async () => {
    cloud.write(WID, 'budget', budget())
    const first = device()
    await first.start()
    cloud.failNext('network', 3)
    first.update(budget({ venuePaid: '20,000' }))
    await settle()
    expect(first.getSnapshot().status).toBe('offline')
    first.stop() // the browser is closed while offline
    expect(JSON.parse(localStorage.getItem(accountCacheKey(USER, 'budget')))).toMatchObject({ dirty: true, doc: { payments: { venuePaid: '20,000' } } })

    const second = device()
    expect(second.getSnapshot().doc.payments.venuePaid).toBe('20,000')
    await second.start()
    await vi.advanceTimersByTimeAsync(40_000)
    expect(cloud.row(WID, 'budget').data.payments.venuePaid).toBe('20,000')
    expect(second.getSnapshot().dirty).toBe(false)
  })

  it('a version-3 cloud document loads without being re-saved, and saves as version 4 only after an edit', async () => {
    const v3 = { version: 3, event: { ...emptyDoc('budget').event, invitedGuests: '200' }, expenses: [{ id: 'a', name: 'צלם', amount: '13,000' }], familyGifts: { enabled: false, items: [] }, notices: { prepaidReserve: null } }
    cloud.write(WID, 'budget', v3)
    const e = device()
    await e.start()
    await vi.advanceTimersByTimeAsync(MAX_WAIT_MS * 2)
    expect(cloud.calls.save).toBe(0)
    expect(e.getSnapshot().doc.expenses[0].paid).toBe('')
    e.update({ ...e.getSnapshot().doc, expenses: [{ id: 'a', name: 'צלם', amount: '13,000', paid: '3,000' }] })
    await settle()
    expect(cloud.row(WID, 'budget').data).toMatchObject({ version: 4, event: { invitedGuests: '200' }, expenses: [{ paid: '3,000' }] })
  })
})

describe('JSON backups — payments', () => {
  it('new backups include venue and expense payments and restore them exactly', () => {
    const doc = budget({ venuePaid: '20,000', photographerPaid: '3,000' })
    const text = createBackup({ budget: doc, tasks: null })
    expect(JSON.parse(text)).toMatchObject({ version: BACKUP_VERSION, budget: { payments: { venuePaid: '20,000' } } })
    const restored = parseBackup(text)
    expect(restored.budget).toEqual(doc)
    // Restoring never double-counts: the same payments, once.
    expect(paymentsOf(restored.budget).totalPaid).toBe(23_000)
    expect(summarizeBudget(restored.budget)).toContain('שולם 23,000 ₪')
  })

  it('old backups (version 1, budgets without payments) import with every payment at 0', () => {
    const old = JSON.stringify({
      format: 'wedding-budget-backup', version: 1, exportedAt: '2026-12-01T10:00:00.000Z',
      budget: { version: 3, event: { invitedGuests: '200', attendanceRate: '100', mealPrice: '350', averageGift: '500' }, expenses: [{ id: 'a', name: 'צלם', amount: '13,000' }], familyGifts: { enabled: false, items: [] }, notices: { prepaidReserve: null } },
      tasks: { version: 1, tasks: [{ id: 't', title: 'לסגור אולם', done: true }] },
    })
    const restored = parseBackup(old)
    expect(restored.budget.expenses).toEqual([{ id: 'a', name: 'צלם', amount: '13,000', paid: '' }])
    expect(restored.budget.payments).toEqual({ venuePaid: '' })
    expect(restored.tasks.tasks).toHaveLength(1)
    const p = paymentsOf(restored.budget)
    expect(p).toMatchObject({ totalPaid: 0, remainingToPay: 70_000 + 13_000 })
    expect(summarizeBudget(restored.budget)).not.toContain('שולם')
  })

  it('malformed payment values in a backup are sanitized like stored data', () => {
    const text = JSON.stringify({ format: 'wedding-budget-backup', version: 2, budget: { ...budget(), payments: { venuePaid: 5 }, expenses: [{ id: 'a', name: 'x', amount: '1', paid: { evil: true } }] } })
    const restored = parseBackup(text)
    expect(restored.budget.payments.venuePaid).toBe('')
    expect(restored.budget.expenses[0].paid).toBe('')
  })
})

import { describe, expect, it } from 'vitest'
import { merge3 } from './merge.js'
import { emptyDoc } from './docs.js'

const budget = (patch = {}) => {
  const doc = emptyDoc('budget')
  return {
    ...doc,
    ...patch,
    event: { ...doc.event, ...patch.event },
    familyGifts: { ...doc.familyGifts, ...patch.familyGifts },
  }
}
const tasks = (...list) => ({ version: 1, tasks: list })
const t = (id, title, done = false) => ({ id, title, done })
const e = (id, name, amount) => ({ id, name, amount })

describe('merge3 — budget', () => {
  it('combines changes to different fields', () => {
    const base = budget({ event: { mealPrice: '300', averageGift: '400' } })
    const local = budget({ event: { mealPrice: '350', averageGift: '400' } })
    const remote = budget({ event: { mealPrice: '300', averageGift: '450' } })
    const { doc, conflicts } = merge3('budget', base, local, remote)
    expect(conflicts).toEqual([])
    expect(doc.event).toMatchObject({ mealPrice: '350', averageGift: '450' })
  })

  it('identical changes on both sides are not a conflict', () => {
    const base = budget()
    const both = budget({ event: { invitedGuests: '200' } })
    expect(merge3('budget', base, both, structuredClone(both)).conflicts).toEqual([])
  })

  it('reports the same field changed differently — never picks a winner silently', () => {
    const base = budget({ event: { mealPrice: '300' } })
    const local = budget({ event: { mealPrice: '350' } })
    const remote = budget({ event: { mealPrice: '320' } })
    const { conflicts } = merge3('budget', base, local, remote)
    expect(conflicts).toEqual([
      expect.objectContaining({ id: 'event.mealPrice', type: 'field', base: '300', local: '350', remote: '320' }),
    ])
  })

  it('applies the user\'s choice for a conflict', () => {
    const base = budget({ event: { mealPrice: '300' } })
    const local = budget({ event: { mealPrice: '350' } })
    const remote = budget({ event: { mealPrice: '320' } })
    expect(merge3('budget', base, local, remote, { 'event.mealPrice': 'remote' }).doc.event.mealPrice).toBe('320')
    expect(merge3('budget', base, local, remote, { 'event.mealPrice': 'local' }).doc.event.mealPrice).toBe('350')
  })

  it('merges expenses by id: additions on both sides, edits to different fields', () => {
    const base = budget({ expenses: [e('a', 'צלם', '9,000')] })
    const local = budget({ expenses: [e('a', 'צלם וידאו', '9,000'), e('l', 'שמלה', '8,000')] })
    const remote = budget({ expenses: [e('a', 'צלם', '9,500'), e('r', 'די-ג׳יי', '6,000')] })
    const { doc, conflicts } = merge3('budget', base, local, remote)
    expect(conflicts).toEqual([])
    expect(doc.expenses).toEqual([e('a', 'צלם וידאו', '9,500'), e('r', 'די-ג׳יי', '6,000'), e('l', 'שמלה', '8,000')])
  })

  it('a deletion of an unchanged item is applied', () => {
    const base = budget({ expenses: [e('a', 'צלם', '9,000'), e('b', 'דיג׳יי', '5,000')] })
    const local = budget({ expenses: [e('a', 'צלם', '9,000')] })
    const remote = budget({ expenses: [e('a', 'צלם', '9,000'), e('b', 'דיג׳יי', '5,000')] })
    const { doc, conflicts } = merge3('budget', base, local, remote)
    expect(conflicts).toEqual([])
    expect(doc.expenses.map((x) => x.id)).toEqual(['a'])
  })

  it('delete vs edit is a conflict; both choices work', () => {
    const base = budget({ expenses: [e('a', 'צלם', '9,000')] })
    const local = budget({ expenses: [] }) // deleted here
    const remote = budget({ expenses: [e('a', 'צלם', '9,900')] }) // edited there
    const { conflicts, doc } = merge3('budget', base, local, remote)
    expect(conflicts).toEqual([expect.objectContaining({ id: 'expenses:a', type: 'item', local: null, remote: e('a', 'צלם', '9,900') })])
    expect(doc.expenses).toEqual([]) // provisional: this device's version
    expect(merge3('budget', base, local, remote, { 'expenses:a': 'remote' }).doc.expenses).toEqual([e('a', 'צלם', '9,900')])
  })

  it('the same expense field edited on both sides is a conflict', () => {
    const base = budget({ expenses: [e('a', 'צלם', '9,000')] })
    const local = budget({ expenses: [e('a', 'צלם', '9,100')] })
    const remote = budget({ expenses: [e('a', 'צלם', '9,200')] })
    expect(merge3('budget', base, local, remote).conflicts.map((c) => c.id)).toEqual(['expenses:a.amount'])
  })

  it('merges family gifts and their switch', () => {
    const base = budget({ familyGifts: { enabled: false, items: [] } })
    const local = budget({ familyGifts: { enabled: true, items: [{ id: 'p', label: 'הורים', amount: '10,000' }] } })
    const remote = budget({ event: { invitedGuests: '250' }, familyGifts: { enabled: false, items: [] } })
    const { doc, conflicts } = merge3('budget', base, local, remote)
    expect(conflicts).toEqual([])
    expect(doc.familyGifts).toEqual({ enabled: true, items: [{ id: 'p', label: 'הורים', amount: '10,000' }] })
    expect(doc.event.invitedGuests).toBe('250')
  })

  it('without a base, any difference is a conflict (nothing is assumed)', () => {
    const local = budget({ event: { mealPrice: '350' } })
    const remote = budget({ event: { mealPrice: '320' } })
    expect(merge3('budget', null, local, remote).conflicts.map((c) => c.id)).toContain('event.mealPrice')
  })

  it('does not mutate its inputs', () => {
    const base = Object.freeze(budget())
    const local = budget({ event: { mealPrice: '1' } })
    const remote = budget({ event: { averageGift: '2' } })
    const snapshot = structuredClone(local)
    merge3('budget', base, local, remote)
    expect(local).toEqual(snapshot)
  })
})

describe('merge3 — tasks', () => {
  it('keeps tasks added on both devices and combines toggles and renames', () => {
    const base = tasks(t('1', 'אולם'), t('2', 'צלם'))
    const local = tasks(t('1', 'אולם', true), t('2', 'צלם'), t('3', 'הזמנות'))
    const remote = tasks(t('1', 'אולם'), t('2', 'צלם וידאו'), t('4', 'שמלה'))
    const { doc, conflicts } = merge3('tasks', base, local, remote)
    expect(conflicts).toEqual([])
    expect(doc.tasks).toEqual([t('1', 'אולם', true), t('2', 'צלם וידאו'), t('4', 'שמלה'), t('3', 'הזמנות')])
  })

  it('a task renamed differently on both devices is a conflict', () => {
    const base = tasks(t('1', 'אולם'))
    const { conflicts } = merge3('tasks', base, tasks(t('1', 'אולם אירועים')), tasks(t('1', 'גן אירועים')))
    expect(conflicts).toEqual([expect.objectContaining({ id: 'tasks:1.title', local: 'אולם אירועים', remote: 'גן אירועים' })])
  })

  it('a task deleted here but completed there is a conflict', () => {
    const base = tasks(t('1', 'אולם'))
    const { conflicts, doc } = merge3('tasks', base, tasks(), tasks(t('1', 'אולם', true)))
    expect(conflicts.map((c) => c.id)).toEqual(['tasks:1'])
    expect(doc.tasks).toEqual([])
    expect(merge3('tasks', base, tasks(), tasks(t('1', 'אולם', true)), { 'tasks:1': 'remote' }).doc.tasks).toEqual([t('1', 'אולם', true)])
  })

  it('a task edited here but deleted there is a conflict; keeping it works', () => {
    const base = tasks(t('1', 'אולם'))
    const result = merge3('tasks', base, tasks(t('1', 'אולם', true)), tasks())
    expect(result.conflicts.map((c) => c.id)).toEqual(['tasks:1'])
    expect(result.doc.tasks).toEqual([t('1', 'אולם', true)])
    expect(merge3('tasks', base, tasks(t('1', 'אולם', true)), tasks(), { 'tasks:1': 'remote' }).doc.tasks).toEqual([])
  })
})

import { describe, expect, it } from 'vitest'
import { isReturningVisitor, markVisited, VISITED_KEY } from './visitMarker.js'
import { emptyDoc } from '../data/docs.js'
import { SAMPLES, seedBudget, seedBudgetCurrent, seedBudgetV2, seedBudgetV3 } from '../test/helpers.js'
import { TASKS_STORAGE_KEY } from './taskStorage.js'
import { BUDGET_STORAGE_KEY } from './budgetStorage.js'

const dump = () => Object.fromEntries(Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i)).map((k) => [k, localStorage.getItem(k)]))
const set = (key, value) => localStorage.setItem(key, typeof value === 'string' ? value : JSON.stringify(value))

describe('isReturningVisitor — real use only', () => {
  it('is false for a clean browser', () => {
    expect(isReturningVisitor()).toBe(false)
  })

  it.each([
    ['budget v4 (current)', () => seedBudgetCurrent(SAMPLES.profit)],
    ['budget v3', () => seedBudgetV3(SAMPLES.profit)],
    ['budget v2', () => seedBudgetV2(SAMPLES.loss)],
    ['budget v1 (first published version)', () => seedBudget(SAMPLES.profit)],
    ['a task list with tasks', () => set(TASKS_STORAGE_KEY, { version: 1, tasks: [{ id: 't1', title: 'לסגור אולם', done: false }] })],
    ['a saved session', () => set('wedding-budget:auth', { access_token: 'x', refresh_token: 'y' })],
    ['the visit marker', () => markVisited()],
  ])('is true with %s', (_label, seed) => {
    seed()
    expect(isReturningVisitor()).toBe(true)
  })

  it.each([
    ['an untouched default budget', () => set(BUDGET_STORAGE_KEY, emptyDoc('budget'))],
    ['an empty task list', () => set(TASKS_STORAGE_KEY, { version: 1, tasks: [] })],
    ['empty strings', () => { set(BUDGET_STORAGE_KEY, ''); set(TASKS_STORAGE_KEY, '') }],
    ['null values', () => { set(BUDGET_STORAGE_KEY, 'null'); set('wedding-budget:auth', 'null'); set(VISITED_KEY, 'null') }],
    ['empty objects', () => { set(BUDGET_STORAGE_KEY, {}); set('wedding-budget:auth', {}); set(VISITED_KEY, {}) }],
    ['corrupted JSON', () => { set(BUDGET_STORAGE_KEY, '{oops'); set(TASKS_STORAGE_KEY, '[1,'); set('wedding-budget:auth', '{') }],
    ['a malformed marker', () => set(VISITED_KEY, { v: 1, at: 'yesterday' })],
    ['unrelated keys', () => { set('other-app:state', { a: 1 }); set('wedding-budget:pending-photo', { email: 'x@example.test', at: 1 }); set('theme', 'dark') }],
  ])('is false with %s', (_label, seed) => {
    seed()
    expect(isReturningVisitor()).toBe(false)
  })

  it('never changes existing keys; the marker is the only key it writes', () => {
    seedBudgetV3(SAMPLES.profit)
    set('wedding-budget:auth', '{')
    const before = dump()
    expect(Object.keys(before).length).toBeGreaterThan(1)
    isReturningVisitor()
    markVisited()
    const after = dump()
    delete after[VISITED_KEY]
    expect(after).toEqual(before)
    expect(JSON.parse(localStorage.getItem(VISITED_KEY))).toMatchObject({ v: 1 })
  })

  it('keeps the first visit time', () => {
    set(VISITED_KEY, { v: 1, at: 123 })
    markVisited()
    expect(JSON.parse(localStorage.getItem(VISITED_KEY))).toEqual({ v: 1, at: 123 })
  })
})

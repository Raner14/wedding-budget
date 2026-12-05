/**
 * Three-way merge of a document edited on this device (`local`) and saved elsewhere meanwhile
 * (`remote`), both starting from the last version this device synchronized (`base`).
 *
 * Changes that do not overlap are combined automatically: different fields, different
 * expenses / gifts / tasks, additions on both sides. A winner is NEVER chosen silently:
 * the same field changed differently on both sides, or an item deleted on one side and edited
 * on the other, is reported as a conflict. Until the user decides (`choices`), a conflict keeps
 * this device's value in `doc` — but callers must not save while `conflicts` is non-empty.
 *
 * Conflict ids are stable strings, e.g. "event.mealPrice", "payments.venuePaid", "expenses:<id>.paid",
 * "expenses:<id>" (deleted vs edited), so choices can be applied by re-running the merge.
 */
import { sameData } from './stableJson.js'

/** Which parts of each document are merged as single values and which as lists of items. */
const SCHEMAS = {
  budget: {
    scalars: (doc) => [
      ...Object.keys(doc?.event ?? {}).map((f) => ['event', f]),
      ['familyGifts', 'enabled'],
      ['notices', 'prepaidReserve'],
      ['payments', 'venuePaid'],
    ],
    lists: [
      { name: 'expenses', get: (d) => d?.expenses, fields: ['name', 'amount', 'paid'] },
      { name: 'familyGifts.items', get: (d) => d?.familyGifts?.items, fields: ['label', 'amount'] },
    ],
  },
  tasks: {
    scalars: () => [],
    lists: [{ name: 'tasks', get: (d) => d?.tasks, fields: ['title', 'done'] }],
  },
}

const getPath = (doc, [a, b]) => doc?.[a]?.[b]

/**
 * @param {'budget'|'tasks'} kind
 * @param {object|null} base    Last synchronized version (null: none — e.g. never synced).
 * @param {object} local
 * @param {object} remote
 * @param {Record<string, 'local'|'remote'>} [choices]
 * @returns {{ doc: object, conflicts: Conflict[] }}
 *
 * @typedef {{ id: string, type: 'field'|'item', list?: string, itemId?: string, field?: string,
 *             base: unknown, local: unknown, remote: unknown }} Conflict
 */
export function merge3(kind, base, local, remote, choices = {}) {
  const schema = SCHEMAS[kind]
  const conflicts = []
  const doc = structuredClone(local)

  // ── Single values ──
  const paths = new Map()
  for (const d of [base, local, remote]) for (const p of schema.scalars(d ?? {})) paths.set(p.join('.'), p)
  for (const [id, path] of paths) {
    const [b, l, r] = [getPath(base, path), getPath(local, path), getPath(remote, path)]
    let value
    if (sameData(l, r) || sameData(r, b)) value = l
    else if (sameData(l, b)) value = r
    else {
      conflicts.push({ id, type: 'field', field: id, base: b, local: l, remote: r })
      value = choices[id] === 'remote' ? r : l
    }
    if (value !== undefined) {
      doc[path[0]] = { ...(doc[path[0]] ?? {}), [path[1]]: structuredClone(value) }
    }
  }

  // ── Lists of items with ids ──
  for (const list of schema.lists) {
    const merged = mergeList(list, list.get(base) ?? [], list.get(local) ?? [], list.get(remote) ?? [], choices, conflicts)
    if (list.name === 'familyGifts.items') doc.familyGifts = { ...doc.familyGifts, items: merged }
    else doc[list.name] = merged
  }

  return { doc, conflicts }
}

function mergeList(list, baseItems, localItems, remoteItems, choices, conflicts) {
  const byId = (items) => new Map(items.map((item) => [item.id, item]))
  const [B, L, R] = [byId(baseItems), byId(localItems), byId(remoteItems)]
  const result = new Map()

  const mergeItem = (b, l, r) => {
    const item = { ...l }
    for (const field of list.fields) {
      const [bv, lv, rv] = [b?.[field], l[field], r[field]]
      if (sameData(lv, rv) || sameData(rv, bv)) continue
      if (sameData(lv, bv)) { item[field] = rv; continue }
      const id = `${list.name}:${l.id}.${field}`
      conflicts.push({ id, type: 'field', list: list.name, itemId: l.id, item: b ?? l, field, base: bv, local: lv, remote: rv })
      if (choices[id] === 'remote') item[field] = rv
    }
    return item
  }

  // Deleted on one side, edited on the other → conflict; deleted and unchanged → deleted.
  const deleteVsEdit = (id, kept, keptSide) => {
    const conflictId = `${list.name}:${id}`
    const b = B.get(id)
    conflicts.push({
      id: conflictId, type: 'item', list: list.name, itemId: id, base: b,
      local: keptSide === 'local' ? kept : null, remote: keptSide === 'remote' ? kept : null,
    })
    const choice = choices[conflictId] ?? 'local'
    return choice === keptSide ? kept : null
  }

  const ids = [...new Set([...R.keys(), ...L.keys(), ...B.keys()])]
  for (const id of ids) {
    const [b, l, r] = [B.get(id), L.get(id), R.get(id)]
    let item = null
    if (l && r) item = mergeItem(b, l, r)
    else if (l && !r) item = !b ? l : sameData(l, b) ? null : deleteVsEdit(id, l, 'local')
    else if (!l && r) item = !b ? r : sameData(r, b) ? null : deleteVsEdit(id, r, 'remote')
    if (item) result.set(id, item)
  }

  // Order: the remote order, then items only this device has, in this device's order.
  const ordered = []
  for (const item of remoteItems) if (result.has(item.id)) ordered.push(result.get(item.id))
  for (const item of localItems) if (result.has(item.id) && !R.has(item.id)) ordered.push(result.get(item.id))
  for (const [id, item] of result) if (!ordered.some((o) => o.id === id)) ordered.push(item)
  return ordered
}

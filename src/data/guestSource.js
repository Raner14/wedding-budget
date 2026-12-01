/**
 * Guest mode: the browser's localStorage, exactly as before accounts existed
 * (same keys, same load/save functions, same migrations).
 */
import { createInitialState, toPersisted } from '../lib/budgetState.js'
import { loadBudget, saveBudget } from '../lib/budgetStorage.js'
import { createInitialTaskState, toPersistedTasks } from '../lib/taskState.js'
import { loadTasks, saveTasks } from '../lib/taskStorage.js'

function createGuestSource(kind) {
  const listeners = new Set()
  const isBudget = kind === 'budget'
  return {
    key: `guest:${kind}`,
    mode: 'guest',
    kind,
    loadState: isBudget ? loadBudget : loadTasks,
    /** @param {object} state  Reducer state (or any object with the persisted fields). */
    save: isBudget ? saveBudget : saveTasks,
    /** The current document in the shared format. */
    getDoc: () => (isBudget ? toPersisted(loadBudget()) : toPersistedTasks(loadTasks())),
    /** Explicit replacement (backup restore). */
    async replace(doc) {
      const ok = isBudget ? saveBudget(createInitialState(doc)) : saveTasks(createInitialTaskState(doc))
      if (!ok) throw new Error('storage')
      for (const listener of listeners) listener(doc)
    },
    onRemoteChange(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
  }
}

export const guestSources = { budget: createGuestSource('budget'), tasks: createGuestSource('tasks') }

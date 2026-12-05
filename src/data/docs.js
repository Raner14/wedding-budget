/**
 * The two synchronized documents — the budget and the task list — in exactly the format the
 * browser already stores (`toPersisted` / `toPersistedTasks`), so every existing sanitizer and
 * migration also protects data coming from the cloud, from backups or from another device.
 */
import { createInitialState, STATE_VERSION, toPersisted } from '../lib/budgetState.js'
import { migrateLegacyBudget, migratePreviousBudget, migrateV3Budget, sanitizeBudget } from '../lib/budgetStorage.js'
import { createInitialTaskState, TASK_STATE_VERSION, toPersistedTasks } from '../lib/taskState.js'
import { sanitizeTasks } from '../lib/taskStorage.js'
import { sameData } from './stableJson.js'

export const KINDS = ['budget', 'tasks']
export const SCHEMA_VERSION = { budget: STATE_VERSION, tasks: TASK_STATE_VERSION }

/** Untrusted data → a clean current-format budget document, or null. Older formats are migrated. */
export function normalizeBudgetDoc(data) {
  const clean = sanitizeBudget(data) ?? migrateV3Budget(data) ?? migratePreviousBudget(data) ?? migrateLegacyBudget(data)
  return clean ? toPersisted(createInitialState(clean)) : null
}

/** Untrusted data → a clean task document, or null. */
export function normalizeTasksDoc(data) {
  const clean = sanitizeTasks(data)
  return clean ? toPersistedTasks(createInitialTaskState(clean)) : null
}

export const normalizeDoc = (kind, data) => (kind === 'budget' ? normalizeBudgetDoc(data) : normalizeTasksDoc(data))

/** What a new, untouched calculator / task list looks like. */
export const emptyDoc = (kind) => (kind === 'budget' ? toPersisted(createInitialState()) : toPersistedTasks(createInitialTaskState()))

/** True when a document holds nothing the user entered (null counts as empty). */
export const isEmptyDoc = (kind, doc) => doc == null || sameData(doc, emptyDoc(kind))

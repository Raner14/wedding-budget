/**
 * One recovery copy of the budget and tasks, taken automatically before anything replaces
 * them (restoring a backup, importing guest data, "start over"). Kept in this browser,
 * separately for guests and for each account.
 */
import { readJSON, writeJSON } from '../lib/safeStorage.js'
import { normalizeBudgetDoc, normalizeTasksDoc } from './docs.js'

export const restorePointKey = (userId) => (userId ? `wedding-budget:account:${userId}:restore-point` : 'wedding-budget:restore-point')

/** @param {string|null} userId  @param {{ budget: object|null, tasks: object|null }} docs  @param {string} reason */
export function saveRestorePoint(userId, { budget, tasks }, reason) {
  return writeJSON(restorePointKey(userId), { v: 1, at: new Date().toISOString(), reason, budget, tasks })
}

export function loadRestorePoint(userId) {
  const data = readJSON(restorePointKey(userId))
  if (!data || data.v !== 1) return null
  const budget = data.budget ? normalizeBudgetDoc(data.budget) : null
  const tasks = data.tasks ? normalizeTasksDoc(data.tasks) : null
  if (!budget && !tasks) return null
  return { at: typeof data.at === 'string' ? data.at : null, reason: String(data.reason ?? ''), budget, tasks }
}

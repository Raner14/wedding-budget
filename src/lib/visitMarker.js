/**
 * Decides whether `/` shows the public landing page or goes straight to the app.
 *
 * Read-only towards every existing key: it never rewrites, migrates or removes budget, task or
 * session data. The only key it writes is its own additive marker.
 */
import { normalizeBudgetDoc, normalizeTasksDoc, isEmptyDoc } from '../data/docs.js'
import { readJSON, writeJSON } from './safeStorage.js'
import {
  BUDGET_STORAGE_KEY, V3_BUDGET_STORAGE_KEY, PREVIOUS_BUDGET_STORAGE_KEY, LEGACY_BUDGET_STORAGE_KEY,
} from './budgetStorage.js'
import { TASKS_STORAGE_KEY } from './taskStorage.js'

export const VISITED_KEY = 'wedding-budget:visited'
/** Must match the storage key the account runtime gives supabase-js. */
const AUTH_STORAGE_KEY = 'wedding-budget:auth'
const BUDGET_KEYS = [BUDGET_STORAGE_KEY, V3_BUDGET_STORAGE_KEY, PREVIOUS_BUDGET_STORAGE_KEY, LEGACY_BUDGET_STORAGE_KEY]

/** Remember that this browser has entered the app (guest or couple). */
export function markVisited() {
  if (hasVisitMarker()) return
  writeJSON(VISITED_KEY, { v: 1, at: Date.now() })
}

function hasVisitMarker() {
  const marker = readJSON(VISITED_KEY)
  return marker != null && typeof marker === 'object' && marker.v === 1 && Number.isFinite(marker.at)
}

/** A saved session object (not an empty or corrupted value); supabase-js validates it on load. */
function hasSession() {
  const session = readJSON(AUTH_STORAGE_KEY)
  return session != null && typeof session === 'object' && !Array.isArray(session) && Object.keys(session).length > 0
}

/** Data the user actually entered: unreadable, empty or untouched-default documents don't count. */
function hasRealData() {
  const budget = BUDGET_KEYS.some((key) => !isEmptyDoc('budget', normalizeBudgetDoc(readJSON(key))))
  return budget || !isEmptyDoc('tasks', normalizeTasksDoc(readJSON(TASKS_STORAGE_KEY)))
}

/**
 * True for someone who has used the app in this browser before: a saved session, real budget or
 * task data (in any stored format version), or the visit marker. Unrelated keys are ignored.
 */
export function isReturningVisitor() {
  try {
    return hasVisitMarker() || hasSession() || hasRealData()
  } catch {
    return false
  }
}

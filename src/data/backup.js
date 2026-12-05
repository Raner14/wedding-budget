/**
 * JSON backup files for both guests and couples with an account. A backup holds ONLY the
 * budget and the task list — never e-mail addresses, user ids, tokens or other credentials.
 * Imported files are untrusted: size-limited, parsed safely, and passed through the same
 * sanitizers and migrations as stored data.
 */
import { formatNumber } from '../lib/format.js'
import { parseBudget } from '../lib/validation.js'
import { calculateBudget } from '../lib/budget.js'
import { createInitialState } from '../lib/budgetState.js'
import { taskProgress } from '../lib/taskState.js'
import { normalizeBudgetDoc, normalizeTasksDoc } from './docs.js'

export const BACKUP_FORMAT = 'wedding-budget-backup'
/**
 * Version 2 carries version-4 budgets (payment tracking). Version-1 files still import (their
 * payments start at 0); a version-1 site refuses version-2 files as "newer" instead of
 * restoring them without the payments.
 */
export const BACKUP_VERSION = 2
export const MAX_BACKUP_BYTES = 1024 * 1024

export const BACKUP_MESSAGES = {
  size: 'הקובץ גדול מדי לגיבוי של האתר (עד 1MB).',
  json: 'זה לא קובץ גיבוי תקין של האתר.',
  empty: 'בקובץ אין תקציב או משימות שאפשר לשחזר.',
  newer: 'הקובץ נוצר בגרסה חדשה יותר של האתר.',
}

/** @param {{ budget: object|null, tasks: object|null }} docs */
export function createBackup({ budget, tasks }, now = new Date()) {
  return JSON.stringify({ format: BACKUP_FORMAT, version: BACKUP_VERSION, exportedAt: now.toISOString(), budget, tasks }, null, 2)
}

export function backupFileName(now = new Date()) {
  const pad = (n) => String(n).padStart(2, '0')
  return `wedding-budget-backup-${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}.json`
}

/**
 * @param {string} text
 * @returns {{ budget: object|null, tasks: object|null, exportedAt: string|null } | { error: string }}
 */
export function parseBackup(text) {
  if (typeof text !== 'string' || text.length > MAX_BACKUP_BYTES) return { error: BACKUP_MESSAGES.size }
  let data
  try {
    data = JSON.parse(text)
  } catch {
    return { error: BACKUP_MESSAGES.json }
  }
  if (!data || typeof data !== 'object' || Array.isArray(data) || data.format !== BACKUP_FORMAT) return { error: BACKUP_MESSAGES.json }
  if (!Number.isInteger(data.version) || data.version < 1) return { error: BACKUP_MESSAGES.json }
  if (data.version > BACKUP_VERSION) return { error: BACKUP_MESSAGES.newer }
  const budget = data.budget == null ? null : normalizeBudgetDoc(data.budget)
  const tasks = data.tasks == null ? null : normalizeTasksDoc(data.tasks)
  if (!budget && !tasks) return { error: BACKUP_MESSAGES.empty }
  const exportedAt = typeof data.exportedAt === 'string' && !Number.isNaN(Date.parse(data.exportedAt)) ? data.exportedAt : null
  return { budget, tasks, exportedAt }
}

/** Reads a File, refusing oversized ones before reading them. */
export async function readBackupFile(file) {
  if (!file) return { error: BACKUP_MESSAGES.json }
  if (file.size > MAX_BACKUP_BYTES) return { error: BACKUP_MESSAGES.size }
  try {
    return parseBackup(await file.text())
  } catch {
    return { error: BACKUP_MESSAGES.json }
  }
}

/** Short, human summaries for previews ("300 מוזמנים · 5 הוצאות · מאזן +9,525 ₪ · שולם 20,000 ₪"). */
export function summarizeBudget(doc) {
  if (!doc) return null
  const parsed = parseBudget(createInitialState(doc))
  const filled = doc.expenses.filter((e) => e.amount.trim() !== '').length
  const parts = []
  if (doc.event.invitedGuests.trim() !== '') parts.push(`${doc.event.invitedGuests} מוזמנים`)
  parts.push(`${formatNumber(filled)} הוצאות עם סכום`)
  if (parsed.errorCount === 0 && !parsed.isEmpty) {
    const { balance, payments } = calculateBudget(parsed.values)
    parts.push(balance >= 0 ? `מאזן +${formatNumber(balance)} ₪` : `מאזן −${formatNumber(-balance)} ₪`)
    if (payments.totalPaid > 0) parts.push(`שולם ${formatNumber(payments.totalPaid)} ₪`)
  }
  return parts.join(' · ')
}

export function summarizeTasks(doc) {
  if (!doc) return null
  const p = taskProgress(doc.tasks)
  return p.total === 0 ? 'אין משימות' : `${formatNumber(p.total)} משימות (${formatNumber(p.completed)} הושלמו)`
}

export function downloadText(text, fileName) {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }))
  const link = document.createElement('a')
  link.href = url
  link.download = fileName
  document.body.appendChild(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

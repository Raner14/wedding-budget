/**
 * The photo chosen in the sign-up form, kept until the e-mail is verified and the couple
 * signs in (only then may it be uploaded). The image itself is stored in IndexedDB — never in
 * localStorage — for at most 7 days; localStorage keeps only a marker (e-mail + time, no image),
 * so the app can ask to choose the photo again when it cannot be restored
 * (another browser, private mode, cleared data).
 */
import { readJSON, writeJSON } from '../lib/safeStorage.js'

const DB_NAME = 'wedding-budget-pending'
const STORE = 'photo'
const ITEM = 'signup'
const MARKER_KEY = 'wedding-budget:pending-photo'
export const PENDING_PHOTO_TTL_MS = 7 * 24 * 60 * 60 * 1000

const normalizeEmail = (email) => String(email ?? '').trim().toLowerCase()

function openDb() {
  return new Promise((resolve, reject) => {
    if (!globalThis.indexedDB) return reject(new Error('no indexedDB'))
    const request = globalThis.indexedDB.open(DB_NAME, 1)
    request.onupgradeneeded = () => request.result.createObjectStore(STORE)
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

async function withStore(mode, run) {
  const db = await openDb()
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, mode)
      const result = run(tx.objectStore(STORE))
      tx.oncomplete = () => resolve(result?.result)
      tx.onerror = () => reject(tx.error)
      tx.onabort = () => reject(tx.error)
    })
  } finally {
    db.close()
  }
}

/** @returns {Promise<boolean>} Whether the photo could be kept. */
export async function savePendingPhoto(blob, email) {
  const at = Date.now()
  writeJSON(MARKER_KEY, { email: normalizeEmail(email), at })
  try {
    await withStore('readwrite', (store) => store.put({ blob, email: normalizeEmail(email), at }, ITEM))
    return true
  } catch {
    return false
  }
}

/** The kept photo for this e-mail, or null (missing, expired, or another account's). */
export async function loadPendingPhoto(email) {
  try {
    const item = await withStore('readonly', (store) => store.get(ITEM))
    if (!item || !(item.blob instanceof Blob)) return null
    if (item.email !== normalizeEmail(email) || Date.now() - item.at > PENDING_PHOTO_TTL_MS) return null
    return item.blob
  } catch {
    return null
  }
}

/** Whether a photo was chosen at sign-up for this e-mail (even if it can no longer be restored). */
export function pendingPhotoRequested(email) {
  const marker = readJSON(MARKER_KEY)
  return Boolean(marker && marker.email === normalizeEmail(email) && Date.now() - marker.at <= PENDING_PHOTO_TTL_MS)
}

export async function clearPendingPhoto() {
  try { globalThis.localStorage?.removeItem(MARKER_KEY) } catch { /* unavailable */ }
  try { await withStore('readwrite', (store) => store.delete(ITEM)) } catch { /* nothing kept */ }
}

import { describe, expect, it, vi } from 'vitest'
import { coupleNames, cleanName, weddingTitle } from './coupleName.js'
import { authErrorMessage, validatePassword, NETWORK_MESSAGE } from './authErrors.js'
import { mergeTaskLists } from './importPlan.js'
import { preparePhoto, PhotoError } from './photo.js'
import { pendingPhotoRequested, savePendingPhoto } from './pendingPhoto.js'
import { toSyncError } from './runtime.js'
import { BACKUP_MESSAGES, createBackup, parseBackup, summarizeTasks } from '../data/backup.js'
import { emptyDoc, isEmptyDoc, normalizeBudgetDoc } from '../data/docs.js'

describe('couple names', () => {
  it('joins Hebrew names with ו and other names with ו-', () => {
    expect(coupleNames({ partner1_name: 'רן', partner2_name: 'עדי' })).toBe('רן ועדי')
    expect(coupleNames({ partner1_name: 'Ran', partner2_name: 'Adi' })).toBe('Ran ו-Adi')
    expect(weddingTitle({ partner1_name: 'רן', partner2_name: '' })).toBe('החתונה של רן')
    expect(weddingTitle(null)).toBe('החתונה שלנו')
  })
  it('cleans control characters, extra spaces and length', () => {
    expect(cleanName('  רן\u0000  כהן ')).toBe('רן כהן')
    expect(cleanName('א'.repeat(60))).toHaveLength(40)
  })
})

describe('auth helpers', () => {
  it('maps errors to Hebrew without revealing whether an account exists', () => {
    expect(authErrorMessage({ code: 'invalid_credentials' })).toBe('האימייל או הסיסמה לא נכונים.')
    expect(authErrorMessage({ message: 'Invalid login credentials' })).toBe('האימייל או הסיסמה לא נכונים.')
    expect(authErrorMessage({ name: 'AuthRetryableFetchError', message: 'Failed to fetch', status: 0 })).toBe(NETWORK_MESSAGE)
  })
  it('requires 8+ characters with letters and digits', () => {
    expect(validatePassword('abc12')).not.toBeNull()
    expect(validatePassword('abcdefgh')).not.toBeNull()
    expect(validatePassword('12345678')).not.toBeNull()
    expect(validatePassword('סיסמה123')).toBeNull()
  })
  it('classifies API errors for the sync engine', () => {
    expect(toSyncError({ message: 'TypeError: Failed to fetch' }).kind).toBe('network')
    expect(toSyncError({ status: 401, message: 'JWT expired' }).kind).toBe('auth')
    expect(toSyncError({ status: 503, message: 'unavailable' }).kind).toBe('server')
    expect(toSyncError({ status: 403, code: '42501', message: 'permission denied' }).kind).toBe('client')
  })
})

describe('mergeTaskLists', () => {
  it('adds only tasks the account does not have (by id or title)', () => {
    const cloud = { version: 1, tasks: [{ id: 'a', title: 'אולם', done: true }] }
    const guest = { version: 1, tasks: [{ id: 'b', title: ' אולם ', done: false }, { id: 'a', title: 'אחר', done: false }, { id: 'c', title: 'צלם', done: false }] }
    expect(mergeTaskLists(cloud, guest).tasks.map((t) => t.id)).toEqual(['a', 'c'])
  })
})

describe('backups', () => {
  const budget = normalizeBudgetDoc({ version: 3, event: { invitedGuests: '200' }, expenses: [], familyGifts: { enabled: false, items: [] }, notices: {} })

  it('round-trips the budget and tasks', () => {
    const tasks = { version: 1, tasks: [{ id: 't', title: 'שמלה', done: false }] }
    const parsed = parseBackup(createBackup({ budget, tasks }, new Date('2026-12-01T00:00:00Z')))
    expect(parsed).toEqual({ budget, tasks, exportedAt: '2026-12-01T00:00:00.000Z' })
  })
  it('rejects broken, foreign, newer and oversized files', () => {
    expect(parseBackup('not json')).toEqual({ error: BACKUP_MESSAGES.json })
    expect(parseBackup('[]')).toEqual({ error: BACKUP_MESSAGES.json })
    expect(parseBackup(JSON.stringify({ format: 'other', version: 1 }))).toEqual({ error: BACKUP_MESSAGES.json })
    expect(parseBackup(JSON.stringify({ format: 'wedding-budget-backup', version: 2, budget }))).toEqual({ error: BACKUP_MESSAGES.newer })
    expect(parseBackup(JSON.stringify({ format: 'wedding-budget-backup', version: 1, budget: { hacked: true } }))).toEqual({ error: BACKUP_MESSAGES.empty })
    expect(parseBackup('x'.repeat(1024 * 1024 + 1))).toEqual({ error: BACKUP_MESSAGES.size })
  })
  it('sanitizes imported data like stored data (and migrates older budget formats)', () => {
    const legacy = { version: 1, event: { invitedGuests: '100', reserveMeals: '0' }, expenses: [{ id: 'x', name: 'n'.repeat(500), amount: '5' }] }
    const parsed = parseBackup(JSON.stringify({ format: 'wedding-budget-backup', version: 1, budget: legacy, tasks: null }))
    expect(parsed.budget.version).toBe(3)
    expect(parsed.budget.expenses[0].name.length).toBeLessThanOrEqual(60)
  })
  it('summarizes tasks', () => {
    expect(summarizeTasks({ tasks: [] })).toBe('אין משימות')
  })
  it('treats untouched documents as empty', () => {
    expect(isEmptyDoc('budget', emptyDoc('budget'))).toBe(true)
    expect(isEmptyDoc('budget', budget)).toBe(false)
    expect(isEmptyDoc('tasks', null)).toBe(true)
  })
})

describe('photo preparation', () => {
  it('accepts only images within the size limit', async () => {
    await expect(preparePhoto(new File(['x'], 'a.txt', { type: 'text/plain' }))).rejects.toBeInstanceOf(PhotoError)
    await expect(preparePhoto(new File(['<svg/>'], 'a.svg', { type: 'image/svg+xml' }))).rejects.toMatchObject({ code: 'type' })
    const big = new File(['x'], 'big.jpg', { type: 'image/jpeg' })
    Object.defineProperty(big, 'size', { value: 16 * 1024 * 1024 })
    await expect(preparePhoto(big)).rejects.toMatchObject({ code: 'size' })
  })
  it('reports images the browser cannot decode (e.g. HEIC)', async () => {
    vi.stubGlobal('createImageBitmap', () => Promise.reject(new Error('decode')))
    await expect(preparePhoto(new File(['x'], 'a.heic', { type: 'image/heic' }))).rejects.toMatchObject({ code: 'decode' })
    vi.unstubAllGlobals()
  })
  it('resizes to at most 1600px and re-encodes (no metadata survives a canvas)', async () => {
    vi.stubGlobal('createImageBitmap', async () => ({ width: 4000, height: 3000, close() {} }))
    const drawn = []
    const realCreate = document.createElement.bind(document)
    vi.spyOn(document, 'createElement').mockImplementation((tag) => {
      if (tag !== 'canvas') return realCreate(tag)
      return {
        width: 0, height: 0,
        getContext: () => ({ drawImage: (...args) => drawn.push(args) }),
        toBlob: (cb, type) => cb(new Blob(['img'], { type })),
      }
    })
    const result = await preparePhoto(new File(['x'], 'a.jpg', { type: 'image/jpeg' }))
    expect(result).toMatchObject({ width: 1600, height: 1200, type: 'image/webp', ext: 'webp' })
    expect(drawn[0].slice(1)).toEqual([0, 0, 1600, 1200])
    vi.unstubAllGlobals()
  })
})

describe('pending sign-up photo', () => {
  it('keeps only a marker in localStorage (never image data)', async () => {
    await savePendingPhoto(new Blob(['secret-image-bytes'], { type: 'image/webp' }), 'A@Example.test ')
    expect(pendingPhotoRequested('a@example.test')).toBe(true)
    expect(pendingPhotoRequested('other@example.test')).toBe(false)
    const all = Object.keys(localStorage).map((k) => localStorage.getItem(k)).join('')
    expect(all).not.toContain('secret-image-bytes')
  })
})

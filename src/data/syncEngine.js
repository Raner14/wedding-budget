/**
 * Cloud synchronization of ONE document (the budget or the task list) of a signed-in couple.
 *
 * Guarantees:
 *  - Edits apply locally at once and are cached per user in localStorage (`dirty` survives
 *    refresh and restarts) until the cloud confirms them.
 *  - Saves are conditional on the last known revision (`save_wedding_document` RPC, atomic on
 *    the server). A rejected save means another device saved first: the engine fetches that
 *    version and merges (see merge.js). Non-overlapping changes merge automatically; real
 *    conflicts stop saving and wait for the user (`resolveConflict`). Nothing stale overwrites
 *    newer data, and no winner is ever chosen silently.
 *  - Network failures retry with backoff (and when the browser comes back online).
 *  - The cache is removed only when it holds nothing unsaved (`clearCacheIfSaved`).
 *
 * No React here: pages subscribe through `subscribe` / `getSnapshot` (useSyncExternalStore).
 */
import { readJSON, writeJSON } from '../lib/safeStorage.js'
import { emptyDoc, normalizeDoc, SCHEMA_VERSION } from './docs.js'
import { merge3 } from './merge.js'
import { sameData } from './stableJson.js'

export const DEBOUNCE_MS = 1500
export const MAX_WAIT_MS = 5000
export const RETRY_DELAYS_MS = [2000, 4000, 8000, 16000, 30000]
const REFRESH_THROTTLE_MS = 30_000
const CACHE_VERSION = 1

export const accountCacheKey = (userId, kind) => `wedding-budget:account:${userId}:${kind}`

/** Errors thrown by the cloud API carry a `kind`: 'network' | 'auth' | 'client' | 'server'. */
export class SyncError extends Error {
  constructor(kind, message) {
    super(message ?? kind)
    this.kind = kind
  }
}

/**
 * @param {{
 *   kind: 'budget'|'tasks', userId: string, weddingId: string,
 *   api: { fetchDocument: Function, fetchRevision: Function, saveDocument: Function },
 *   win?: Window | null, timers?: { setTimeout: Function, clearTimeout: Function }, now?: () => number,
 * }} options
 */
export function createSyncEngine({ kind, userId, weddingId, api, win = globalThis.window ?? null, timers = globalThis, now = Date.now }) {
  const key = accountCacheKey(userId, kind)
  const listeners = new Set()
  const remoteListeners = new Set()

  // ── Persistent part (cached) ──
  let doc = null // this device's current version
  let base = null // the cloud version `doc` started from (null = the cloud had nothing)
  let revision = 0
  let dirty = false
  let conflict = null // { base, remote, remoteRevision, conflicts }
  let hasCache = false

  // ── Runtime part ──
  let phase = 'loading' // 'loading' | 'ready' | 'failed'
  let status = 'idle' // 'idle' | 'saving' | 'saved' | 'offline' | 'auth' | 'error' | 'conflict' | 'unsupported'
  let remoteEmpty = null
  let lastMergedAt = null
  let failures = 0
  let debounceTimer = null
  let maxWaitTimer = null
  let retryTimer = null
  let pushing = null
  let pulling = null
  let lastRefresh = 0
  let stopped = false
  let snapshot = null

  // ── Cache ──
  const cached = readJSON(key)
  if (cached && cached.v === CACHE_VERSION) {
    const cachedDoc = normalizeDoc(kind, cached.doc)
    if (cachedDoc) {
      doc = cachedDoc
      base = cached.base == null ? null : normalizeDoc(kind, cached.base)
      revision = Number.isSafeInteger(cached.revision) && cached.revision >= 0 ? cached.revision : 0
      dirty = cached.dirty === true
      if (cached.conflict && typeof cached.conflict === 'object') {
        const remote = normalizeDoc(kind, cached.conflict.remote)
        if (remote) {
          conflict = {
            base: cached.conflict.base == null ? null : normalizeDoc(kind, cached.conflict.base),
            remote,
            remoteRevision: Number(cached.conflict.remoteRevision) || 0,
            conflicts: merge3(kind, cached.conflict.base ?? emptyDoc(kind), doc, remote).conflicts,
          }
          status = 'conflict'
        }
      }
      hasCache = true
      phase = 'ready'
    }
  }

  function persist() {
    hasCache = true
    writeJSON(key, {
      v: CACHE_VERSION,
      doc,
      base,
      revision,
      dirty,
      conflict: conflict && { base: conflict.base, remote: conflict.remote, remoteRevision: conflict.remoteRevision },
      savedAt: now(),
    })
  }

  function emit() {
    snapshot = null
    for (const listener of listeners) listener()
  }

  function notifyRemote() {
    for (const listener of remoteListeners) listener(doc)
  }

  function getSnapshot() {
    snapshot ??= Object.freeze({
      phase,
      doc,
      status,
      dirty,
      remoteEmpty,
      conflict,
      lastMergedAt,
      hasUnsavedChanges: dirty || conflict !== null,
    })
    return snapshot
  }

  // ── Timers ──
  function clearTimers() {
    for (const t of [debounceTimer, maxWaitTimer, retryTimer]) if (t) timers.clearTimeout(t)
    debounceTimer = maxWaitTimer = retryTimer = null
  }

  function schedulePush(delay = DEBOUNCE_MS) {
    if (stopped || conflict) return
    if (debounceTimer) timers.clearTimeout(debounceTimer)
    debounceTimer = timers.setTimeout(() => { debounceTimer = null; push() }, delay)
    maxWaitTimer ??= timers.setTimeout(() => { maxWaitTimer = null; push() }, MAX_WAIT_MS)
  }

  function scheduleRetry() {
    if (stopped) return
    const delay = RETRY_DELAYS_MS[Math.min(failures, RETRY_DELAYS_MS.length - 1)]
    failures++
    if (retryTimer) timers.clearTimeout(retryTimer)
    retryTimer = timers.setTimeout(() => { retryTimer = null; retry() }, delay)
  }

  function handleError(err) {
    const errorKind = err instanceof SyncError ? err.kind : 'network'
    status = errorKind === 'network' ? 'offline' : errorKind === 'auth' ? 'auth' : 'error'
    // Client errors (bad request, forbidden) will not fix themselves: wait for the user.
    if (errorKind !== 'client') scheduleRetry()
    emit()
  }

  // ── Pull: fetch the cloud version and reconcile ──
  function applyRemote(row) {
    const remoteDoc = row.data == null ? null : normalizeDoc(kind, row.data)
    if (row.data != null && !remoteDoc) {
      // Written by a newer version of the site, or damaged: never overwrite what we cannot read.
      status = 'unsupported'
      if (!doc) { doc = emptyDoc(kind); phase = 'failed' }
      emit()
      return
    }
    remoteEmpty = row.data == null
    const remoteOrEmpty = remoteDoc ?? emptyDoc(kind)

    if (!hasCache) {
      doc = remoteOrEmpty
      base = remoteDoc
      revision = row.revision
      dirty = false
      persist()
      phase = 'ready'
      notifyRemote()
    } else if (row.revision === revision) {
      if (dirty) schedulePush(0)
    } else if (!dirty) {
      doc = remoteOrEmpty
      base = remoteDoc
      revision = row.revision
      persist()
      notifyRemote()
    } else {
      const mergeBase = base ?? emptyDoc(kind)
      const merged = merge3(kind, mergeBase, doc, remoteOrEmpty)
      if (merged.conflicts.length > 0) {
        conflict = { base, remote: remoteOrEmpty, remoteRevision: row.revision, conflicts: merged.conflicts }
        status = 'conflict'
        clearTimers()
        persist()
        emit()
        return
      }
      doc = merged.doc
      base = remoteDoc
      revision = row.revision
      dirty = !sameData(doc, remoteOrEmpty)
      lastMergedAt = now()
      persist()
      notifyRemote()
      if (dirty) schedulePush(0)
    }
    phase = 'ready'
    // Nothing left to save → never leave a stale "saving…" / "offline" behind.
    if (!dirty && !conflict && !pushing) status = 'saved'
    emit()
  }

  function pull() {
    if (stopped) return Promise.resolve()
    pulling ??= (async () => {
      if (pushing) await pushing
      try {
        applyRemote(await api.fetchDocument(weddingId, kind))
        failures = 0
      } catch (err) {
        if (phase === 'loading') phase = 'failed'
        handleError(err)
      } finally {
        lastRefresh = now()
      }
    })().finally(() => { pulling = null })
    return pulling
  }

  /** Cheap check on focus / tab return: fetches the revision only, and the document if it changed. */
  async function refresh() {
    if (stopped || phase !== 'ready' || conflict || now() - lastRefresh < REFRESH_THROTTLE_MS) return
    lastRefresh = now()
    try {
      const remoteRevision = await api.fetchRevision(weddingId, kind)
      if (remoteRevision !== revision) await pull()
    } catch {
      // A failed background check is not an error the user needs to see.
    }
  }

  // ── Push: conditional save ──
  function push() {
    if (pulling) return pulling.then(() => push())
    if (stopped || pushing || !dirty || conflict || phase !== 'ready' || status === 'unsupported') return pushing ?? Promise.resolve()
    if (debounceTimer) timers.clearTimeout(debounceTimer)
    if (maxWaitTimer) timers.clearTimeout(maxWaitTimer)
    debounceTimer = maxWaitTimer = null
    const sending = doc
    status = 'saving'
    emit()
    pushing = (async () => {
      let newRevision
      try {
        newRevision = await api.saveDocument(weddingId, kind, sending, SCHEMA_VERSION[kind], revision, false)
      } catch (err) {
        handleError(err)
        return
      } finally {
        pushing = null
      }
      if (newRevision == null) {
        // Another device saved first: fetch its version and merge (never overwrite it).
        await pull()
        return
      }
      failures = 0
      if (retryTimer) { timers.clearTimeout(retryTimer); retryTimer = null }
      base = sending
      revision = newRevision
      remoteEmpty = false
      dirty = !sameData(doc, sending)
      status = dirty ? 'saving' : 'saved'
      persist()
      emit()
      if (dirty) schedulePush()
    })()
    return pushing
  }

  function retry() {
    if (stopped) return Promise.resolve()
    if (status === 'unsupported') return pull()
    if (phase !== 'ready') return pull()
    return dirty ? push() : pull()
  }

  // ── Public API ──
  function update(nextDoc) {
    if (stopped || phase !== 'ready' || sameData(nextDoc, doc)) return
    doc = nextDoc
    // An empty cloud (base null) is the same as an untouched document.
    dirty = !sameData(doc, base ?? emptyDoc(kind))
    persist()
    if (dirty && !conflict && status !== 'unsupported') {
      status = status === 'offline' || status === 'auth' || status === 'error' ? status : 'saving'
      schedulePush()
    } else if (!dirty && !conflict && status === 'saving' && !pushing) status = 'saved'
    emit()
  }

  /**
   * Applies the user's decisions for every conflict, then saves (conditionally, as always).
   * @param {Record<string, 'local'|'remote'>} choices  One entry per conflict id.
   */
  function resolveConflict(choices) {
    if (!conflict) return Promise.resolve()
    const missing = conflict.conflicts.filter((c) => choices[c.id] !== 'local' && choices[c.id] !== 'remote')
    if (missing.length > 0) throw new Error('every conflict needs a choice')
    const resolved = merge3(kind, conflict.base ?? emptyDoc(kind), doc, conflict.remote, choices).doc
    const normalized = normalizeDoc(kind, resolved) ?? resolved
    doc = normalized
    base = conflict.remote
    revision = conflict.remoteRevision
    dirty = !sameData(doc, conflict.remote)
    conflict = null
    status = dirty ? 'saving' : 'saved'
    persist()
    notifyRemote()
    emit()
    return dirty ? push() : Promise.resolve()
  }

  /**
   * Explicit replacement (guest import, backup restore). Conditional on the current revision;
   * with `keepBackup` the replaced cloud version is kept on the server. Verified by reading back.
   * @returns {Promise<void>} Rejects with SyncError('stale' | 'verify' | …) — nothing is lost locally.
   */
  async function replaceWith(nextDoc, { keepBackup = true } = {}) {
    if (pushing) await pushing
    if (conflict) throw new SyncError('conflict')
    clearTimers()
    status = 'saving'
    emit()
    let newRevision
    try {
      newRevision = await api.saveDocument(weddingId, kind, nextDoc, SCHEMA_VERSION[kind], revision, keepBackup)
    } catch (err) {
      handleError(err)
      throw err
    }
    if (newRevision == null) {
      await pull()
      throw new SyncError('stale')
    }
    const check = await api.fetchDocument(weddingId, kind).catch(() => null)
    if (!check || check.revision !== newRevision || !sameData(normalizeDoc(kind, check.data), nextDoc)) {
      await pull()
      throw new SyncError('verify')
    }
    doc = nextDoc
    base = nextDoc
    revision = newRevision
    dirty = false
    remoteEmpty = false
    status = 'saved'
    persist()
    notifyRemote()
    emit()
  }

  /** Saves now. Resolves true when everything is in the cloud, false otherwise. */
  async function flush() {
    if (conflict) return false
    for (let attempt = 0; attempt < 3 && dirty; attempt++) {
      if (status === 'unsupported') return false
      await push()
      if (pulling) await pulling
      if (conflict) return false
      if (dirty && (status === 'offline' || status === 'auth' || status === 'error')) return false
    }
    return !dirty
  }

  function clearCacheIfSaved() {
    if (dirty || conflict) return false
    try { globalThis.localStorage?.removeItem(key) } catch { /* storage unavailable */ }
    hasCache = false
    return true
  }

  /** Back online, or back to the tab: save anything pending now (whatever the last status was). */
  function resume() {
    if (stopped || conflict) return
    if (dirty || status === 'offline' || status === 'auth' || status === 'error') {
      failures = 0
      if (retryTimer) { timers.clearTimeout(retryTimer); retryTimer = null }
      retry()
    } else {
      refresh()
    }
  }
  const onOnline = () => resume()
  const onHide = () => { if (win?.document?.visibilityState === 'hidden') push() }
  const onPageHide = () => push()
  const onFocus = () => { if (win?.document?.visibilityState !== 'hidden') resume() }

  function start() {
    win?.addEventListener('online', onOnline)
    win?.addEventListener('pagehide', onPageHide)
    win?.addEventListener('focus', onFocus)
    win?.document?.addEventListener('visibilitychange', onHide)
    win?.document?.addEventListener('visibilitychange', onFocus)
    if (dirty && !conflict) status = 'saving'
    emit()
    return pull()
  }

  function stop() {
    stopped = true
    clearTimers()
    win?.removeEventListener('online', onOnline)
    win?.removeEventListener('pagehide', onPageHide)
    win?.removeEventListener('focus', onFocus)
    win?.document?.removeEventListener('visibilitychange', onHide)
    win?.document?.removeEventListener('visibilitychange', onFocus)
    listeners.clear()
    remoteListeners.clear()
  }

  return {
    kind,
    start,
    stop,
    update,
    flush,
    retry,
    refresh,
    resolveConflict,
    replaceWith,
    resume,
    clearCacheIfSaved,
    getSnapshot,
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    /** Called with the new document whenever it changes for a reason other than `update`. */
    onRemoteChange(listener) {
      remoteListeners.add(listener)
      return () => remoteListeners.delete(listener)
    },
  }
}

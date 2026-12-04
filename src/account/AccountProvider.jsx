import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { accountsEnabled, SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL } from '../config.js'
import { KINDS, isEmptyDoc } from '../data/docs.js'
import { guestSources } from '../data/guestSource.js'
import { sameData } from '../data/stableJson.js'
import { readJSON, writeJSON } from '../lib/safeStorage.js'
import { AccountContext, GUEST_ACCOUNT, importHandledKey, profileCacheKey, useEngineSnapshot } from './accountContext.js'
import { clearPendingPhoto, loadPendingPhoto, pendingPhotoRequested } from './pendingPhoto.js'

/** Must match the storage key the runtime gives supabase-js. */
const AUTH_STORAGE_KEY = 'wedding-budget:auth'
const FLUSH_TIMEOUT_MS = 8000


function hasStoredSession() {
  try {
    return globalThis.localStorage?.getItem(AUTH_STORAGE_KEY) != null
  } catch {
    return false
  }
}

const loadDefaultRuntime = () =>
  import('./runtime.js').then((m) => m.createRuntime({ url: SUPABASE_URL, key: SUPABASE_PUBLISHABLE_KEY }))

const withTimeout = (promise, ms, fallback) =>
  Promise.race([promise, new Promise((resolve) => setTimeout(() => resolve(fallback), ms))])

const pickProfile = (w) => w && {
  id: w.id, partner1_name: w.partner1_name ?? '', partner2_name: w.partner2_name ?? '', photo_path: w.photo_path ?? null,
}

/**
 * Optional accounts. With accounts disabled (or for anyone not signed in) the app is in guest
 * mode and behaves exactly as before. Signed in, each document gets a sync engine.
 *
 * @param {{ children: React.ReactNode, enabled?: boolean, loadRuntime?: () => Promise<object> }} props
 *   `loadRuntime` is injectable for tests (a fake Supabase).
 */
export default function AccountProvider({ children, enabled = accountsEnabled, loadRuntime = loadDefaultRuntime }) {
  const [runtime, setRuntime] = useState(null)
  const [status, setStatus] = useState(() => (enabled && hasStoredSession() ? 'loading' : 'guest'))
  const [user, setUser] = useState(null)
  const [wedding, setWedding] = useState(null)
  const [engines, setEngines] = useState(null)
  const [profileError, setProfileError] = useState(null)
  const [photoNotice, setPhotoNotice] = useState(null)
  const [recovery, setRecovery] = useState(false)
  /** True once the stored session (or one arriving in an e-mail link) has been checked. */
  const [authReady, setAuthReady] = useState(false)
  /** Why the couple just left ('signed-out' | 'deleted'): pages send them home, not to the login page. */
  const [exitReason, setExitReason] = useState(null)

  const runtimePromise = useRef(null)
  const userRef = useRef(null)
  const enginesRef = useRef(null)
  const signingOut = useRef(false)

  const ensureRuntime = useCallback(() => {
    if (!enabled) return Promise.reject(new Error('accounts disabled'))
    runtimePromise.current ??= loadRuntime().then((rt) => {
      setRuntime(rt)
      return rt
    })
    return runtimePromise.current
  }, [enabled, loadRuntime])

  const stopEngines = useCallback(({ clearSaved }) => {
    const current = enginesRef.current
    let allClean = true
    if (current) {
      for (const kind of KINDS) {
        if (clearSaved) allClean = current[kind].clearCacheIfSaved() && allClean
        current[kind].stop()
      }
    }
    enginesRef.current = null
    setEngines(null)
    return allClean
  }, [])

  const becomeGuest = useCallback(() => {
    userRef.current = null
    setUser(null)
    setWedding(null)
    setProfileError(null)
    setPhotoNotice(null)
    setStatus('guest')
  }, [])

  // Loads the wedding profile (names, photo) and starts the sync engines for this user.
  const loadProfile = useCallback(async (rt, signedInUser) => {
    const cached = readJSON(profileCacheKey(signedInUser.id))
    let profile
    try {
      profile = pickProfile(await rt.api.fetchWedding())
      if (profile) writeJSON(profileCacheKey(signedInUser.id), profile)
    } catch {
      profile = cached?.id ? cached : null
    }
    if (userRef.current?.id !== signedInUser.id) return
    if (!profile) {
      setProfileError('network')
      return
    }
    setProfileError(null)
    setWedding(profile)
    if (!enginesRef.current) {
      // Loaded only for signed-in couples (guests never need the sync code).
      const { createSyncEngine } = await import('../data/syncEngine.js')
      if (userRef.current?.id !== signedInUser.id || enginesRef.current) return
      const created = {}
      for (const kind of KINDS) created[kind] = createSyncEngine({ kind, userId: signedInUser.id, weddingId: profile.id, api: rt.api })
      enginesRef.current = created
      setEngines(created)
      await Promise.all(KINDS.map((kind) => created[kind].start()))
    }
  }, [])

  const handleSession = useCallback((rt, session, event) => {
    if (event === 'PASSWORD_RECOVERY') setRecovery(true)
    const nextUser = session?.user ?? null
    if (!nextUser) {
      if (userRef.current) stopEngines({ clearSaved: false }) // signed out elsewhere: keep any unsaved cache
      becomeGuest()
      return
    }
    if (userRef.current?.id === nextUser.id) {
      setUser(nextUser) // e.g. e-mail changed
      if (event === 'TOKEN_REFRESHED') {
        for (const kind of KINDS) if (enginesRef.current?.[kind].getSnapshot().status === 'auth') enginesRef.current[kind].retry()
      }
      return
    }
    if (userRef.current) stopEngines({ clearSaved: false })
    userRef.current = nextUser
    setExitReason(null)
    setUser(nextUser)
    setWedding(null)
    setStatus('signed-in')
    loadProfile(rt, nextUser)
  }, [becomeGuest, loadProfile, stopEngines])

  // A stored session → load Supabase right away (guests without one never download it).
  useEffect(() => {
    if (status === 'loading') ensureRuntime().catch(() => setStatus('guest'))
    // Only on mount: later loads are triggered by account pages through ensureRuntime().
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    if (!runtime) return undefined
    let active = true
    runtime.auth.getSession().then(
      (session) => { if (active) { handleSession(runtime, session, 'INITIAL'); setAuthReady(true) } },
      () => { if (active) { if (!userRef.current) setStatus('guest'); setAuthReady(true) } },
    )
    const unsubscribe = runtime.auth.onAuthStateChange((event, session) => {
      if (active && !signingOut.current) handleSession(runtime, session, event)
    })
    return () => {
      active = false
      unsubscribe()
    }
  }, [runtime, handleSession])

  // Stop engines when the provider goes away.
  useEffect(() => () => enginesRef.current && KINDS.forEach((k) => enginesRef.current?.[k].stop()), [])

  // Signed URL for the couple photo (private bucket). Stored with its path, so a stale URL is never shown.
  const [signedPhoto, setSignedPhoto] = useState(null)
  const photoPath = wedding?.photo_path ?? null
  useEffect(() => {
    if (!runtime || !photoPath) return undefined
    let active = true
    runtime.api.signedPhotoUrl(photoPath).then(
      (url) => { if (active) setSignedPhoto({ path: photoPath, url }) },
      () => { if (active) setSignedPhoto(null) },
    )
    return () => { active = false }
  }, [runtime, photoPath])
  const photoUrl = photoPath && signedPhoto?.path === photoPath ? signedPhoto.url : null

  const updateWedding = useCallback(async (patch) => {
    const updated = pickProfile(await runtime.api.updateWedding(wedding.id, patch))
    setWedding(updated)
    writeJSON(profileCacheKey(userRef.current.id), updated)
    return updated
  }, [runtime, wedding])

  const setPhoto = useCallback(async (prepared) => {
    const updated = pickProfile(prepared ? await runtime.api.replacePhoto(wedding, prepared) : await runtime.api.removePhoto(wedding))
    setWedding(updated)
    setPhotoNotice(null)
    writeJSON(profileCacheKey(userRef.current.id), updated)
    return updated
  }, [runtime, wedding])

  // The photo chosen at sign-up is uploaded on the first sign-in (only now is it allowed).
  useEffect(() => {
    if (!runtime || !wedding || !user?.email || wedding.photo_path) return undefined
    if (!pendingPhotoRequested(user.email)) return undefined
    let active = true
    ;(async () => {
      const blob = await loadPendingPhoto(user.email)
      if (!active) return
      if (!blob) { setPhotoNotice('reselect'); return }
      try {
        const type = blob.type === 'image/jpeg' ? 'image/jpeg' : 'image/webp'
        const updated = pickProfile(await runtime.api.replacePhoto(wedding, { blob, type, ext: type === 'image/jpeg' ? 'jpg' : 'webp' }))
        if (!active) return
        setWedding(updated)
        writeJSON(profileCacheKey(user.id), updated)
        await clearPendingPhoto()
      } catch {
        if (active) setPhotoNotice('upload-failed')
      }
    })()
    return () => { active = false }
  }, [runtime, wedding, user])

  // Offer to bring this browser's guest data into the account (once both documents are loaded).
  const budgetSnap = useEngineSnapshot(engines?.budget ?? null)
  const tasksSnap = useEngineSnapshot(engines?.tasks ?? null)
  const [importClosedFor, setImportClosedFor] = useState(null)
  const bothReady = budgetSnap?.phase === 'ready' && tasksSnap?.phase === 'ready'
  const importOffer = useMemo(() => {
    if (!engines || !user || !bothReady || importClosedFor === user.id) return null
    if (readJSON(importHandledKey(user.id))) return null
    const guest = { budget: guestSources.budget.getDoc(), tasks: guestSources.tasks.getDoc() }
    const cloud = { budget: engines.budget.getSnapshot().doc, tasks: engines.tasks.getSnapshot().doc }
    // Only what this browser has that the account does not already have exactly.
    const kinds = KINDS.filter((kind) => !isEmptyDoc(kind, guest[kind]) && !sameData(guest[kind], cloud[kind]))
    return kinds.length > 0 ? { guest, kinds } : null
  }, [engines, user, bothReady, importClosedFor])

  /** @param {boolean} handled  true: never ask again for this account; false: ask again next time. */
  const finishImport = useCallback((handled) => {
    const userId = userRef.current?.id
    if (handled && userId) writeJSON(importHandledKey(userId), { at: Date.now() })
    setImportClosedFor(userId ?? null)
  }, [])

  /** Signs out on this device. Unsaved changes stay cached for this account (never discarded). */
  const finishSignOut = useCallback(async () => {
    signingOut.current = true
    const userId = userRef.current?.id
    const allClean = stopEngines({ clearSaved: true })
    if (allClean && userId) {
      try { globalThis.localStorage?.removeItem(profileCacheKey(userId)) } catch { /* unavailable */ }
    }
    try {
      await runtime?.auth.signOut()
    } finally {
      signingOut.current = false
      setExitReason('signed-out')
      becomeGuest()
    }
  }, [runtime, stopEngines, becomeGuest])

  /**
   * Saves everything, then signs out. Resolves { ok: false } — without signing out — when
   * something could not be saved, so the user can decide (see finishSignOut).
   */
  const requestSignOut = useCallback(async () => {
    const current = enginesRef.current
    if (current) {
      const results = await Promise.all(KINDS.map((kind) => withTimeout(current[kind].flush(), FLUSH_TIMEOUT_MS, false)))
      if (results.some((ok) => !ok)) return { ok: false }
    }
    await finishSignOut()
    return { ok: true }
  }, [finishSignOut])

  const deleteAccount = useCallback(async () => {
    signingOut.current = true
    try {
      await runtime.api.deleteAccount(wedding)
      const userId = userRef.current?.id
      const current = enginesRef.current
      if (current) for (const kind of KINDS) current[kind].stop()
      enginesRef.current = null
      setEngines(null)
      if (userId) {
        for (const suffix of ['budget', 'tasks', 'profile', 'import-handled', 'restore-point']) {
          try { globalThis.localStorage?.removeItem(`wedding-budget:account:${userId}:${suffix}`) } catch { /* unavailable */ }
        }
      }
      setExitReason('deleted')
      becomeGuest()
    } finally {
      signingOut.current = false
    }
  }, [runtime, wedding, becomeGuest])

  const retryProfile = useCallback(() => {
    if (runtime && userRef.current) loadProfile(runtime, userRef.current)
  }, [runtime, loadProfile])

  const value = useMemo(() => {
    if (!enabled) return GUEST_ACCOUNT
    return {
      enabled: true,
      status,
      user,
      wedding,
      engines,
      runtime,
      photoUrl,
      photoNotice,
      profileError,
      importOffer,
      recovery,
      authReady,
      exitReason,
      ensureRuntime,
      updateWedding,
      setPhoto,
      requestSignOut,
      finishSignOut,
      deleteAccount,
      retryProfile,
      finishImport,
      clearRecovery: () => setRecovery(false),
      dismissPhotoNotice: () => setPhotoNotice(null),
    }
  }, [enabled, status, user, wedding, engines, runtime, photoUrl, photoNotice, profileError, importOffer, recovery, authReady, exitReason,
    ensureRuntime, updateWedding, setPhoto, requestSignOut, finishSignOut, deleteAccount, retryProfile, finishImport])

  return <AccountContext.Provider value={value}>{children}</AccountContext.Provider>
}


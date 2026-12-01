/**
 * Account state shared by the whole app, and the hooks pages use to reach their data.
 * Guest mode (the default, and the only mode when accounts are disabled) behaves exactly
 * like the site did before accounts existed.
 */
import { createContext, useContext, useMemo, useSyncExternalStore } from 'react'
import { createAccountSource } from '../data/accountSource.js'
import { guestSources } from '../data/guestSource.js'

export const GUEST_ACCOUNT = Object.freeze({
  enabled: false,
  status: 'guest',
  user: null,
  wedding: null,
  engines: null,
  photoUrl: null,
  profileError: null,
  notices: [],
  importOffer: null,
})

export const AccountContext = createContext(GUEST_ACCOUNT)

export const profileCacheKey = (userId) => `wedding-budget:account:${userId}:profile`
export const importHandledKey = (userId) => `wedding-budget:account:${userId}:import-handled`

/** @returns {typeof GUEST_ACCOUNT & Record<string, any>} */
export const useAccount = () => useContext(AccountContext)

const noSubscribe = () => () => {}
const noSnapshot = () => null

/** Subscribes to an engine's state (null-safe). */
export function useEngineSnapshot(engine) {
  return useSyncExternalStore(engine ? engine.subscribe : noSubscribe, engine ? engine.getSnapshot : noSnapshot)
}

/**
 * The data source of a page: the browser (guest) or the couple's account.
 * @param {'budget'|'tasks'} kind
 * @returns {{ status: 'ready', source: object } | { status: 'loading' } | { status: 'failed', reason?: string, retry: () => void }}
 */
export function useDocumentSource(kind) {
  const account = useAccount()
  const engine = account.status === 'signed-in' ? account.engines?.[kind] ?? null : null
  const snapshot = useEngineSnapshot(engine)
  const userId = account.user?.id
  const source = useMemo(() => (engine ? createAccountSource(engine, userId) : null), [engine, userId])

  if (account.status === 'guest') return { status: 'ready', source: guestSources[kind] }
  if (!engine) {
    return account.profileError ? { status: 'failed', reason: account.profileError, retry: account.retryProfile } : { status: 'loading' }
  }
  if (snapshot.phase === 'loading') return { status: 'loading' }
  if (snapshot.phase === 'failed') return { status: 'failed', reason: snapshot.status, retry: engine.retry }
  return { status: 'ready', source }
}

/** Combined cloud-save state of both documents, for the save indicator. */
export function useSyncStatus() {
  const account = useAccount()
  const budget = useEngineSnapshot(account.engines?.budget ?? null)
  const tasks = useEngineSnapshot(account.engines?.tasks ?? null)
  if (account.status !== 'signed-in') return null
  const snaps = [budget, tasks].filter(Boolean)
  if (snaps.length === 0) return { status: 'loading' }
  const order = ['conflict', 'unsupported', 'error', 'auth', 'offline', 'saving']
  const worst = order.find((s) => snaps.some((x) => x.status === s))
  const status = worst ?? (snaps.some((x) => x.phase === 'loading') ? 'loading' : 'saved')
  const lastMergedAt = Math.max(0, ...snaps.map((x) => x.lastMergedAt ?? 0)) || null
  return { status, lastMergedAt, hasUnsavedChanges: snaps.some((x) => x.hasUnsavedChanges) }
}

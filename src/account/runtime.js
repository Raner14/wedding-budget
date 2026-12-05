/**
 * Everything that talks to Supabase. Loaded with a dynamic import() only when accounts are
 * enabled AND needed (a stored session, or an account page), so guests never download it.
 *
 * Only the public project URL and publishable key are used. Authorization is enforced by
 * Row Level Security on the server; nothing here is trusted for security.
 */
import { createClient } from '@supabase/supabase-js'
import { SyncError } from '../data/syncEngine.js'

export const AUTH_STORAGE_KEY = 'wedding-budget:auth'
export const PHOTO_BUCKET = 'couple-photos'
const SIGNED_URL_SECONDS = 60 * 60

/** Maps PostgREST / Storage / fetch errors to the sync engine's error kinds. */
export function toSyncError(error) {
  if (error instanceof SyncError) return error
  const status = Number(error?.status ?? error?.statusCode ?? 0)
  const code = String(error?.code ?? '')
  const message = String(error?.message ?? '')
  if (/fetch|network|Load failed|ECONN|timeout/i.test(message) && !status) return new SyncError('network', message)
  if (status === 401 || code === 'PGRST301' || code === 'PGRST303' || /JWT/i.test(message)) return new SyncError('auth', message)
  if (status >= 500 || status === 0) return new SyncError(status === 0 ? 'network' : 'server', message)
  return new SyncError('client', message)
}

async function call(promise) {
  let result
  try {
    result = await promise
  } catch (err) {
    throw toSyncError(err)
  }
  if (result.error) throw toSyncError({ ...result.error, status: result.error.status ?? result.status })
  return result.data
}

/** Requests never hang forever (a stalled mobile connection): after 30s they fail and are retried. */
const REQUEST_TIMEOUT_MS = 30_000
function fetchWithTimeout(input, init = {}) {
  const timeout = typeof AbortSignal.timeout === 'function' ? AbortSignal.timeout(REQUEST_TIMEOUT_MS) : undefined
  let signal = init.signal ?? timeout
  if (init.signal && timeout && typeof AbortSignal.any === 'function') signal = AbortSignal.any([init.signal, timeout])
  return fetch(input, { ...init, signal })
}

export function createRuntime({ url, key, origin = globalThis.location?.origin ?? '' }) {
  const supabase = createClient(url, key, {
    global: { fetch: fetchWithTimeout },
    auth: {
      flowType: 'pkce',
      storageKey: AUTH_STORAGE_KEY,
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
    },
  })

  const auth = {
    async getSession() {
      const { data } = await supabase.auth.getSession()
      return data.session
    },
    onAuthStateChange(callback) {
      const { data } = supabase.auth.onAuthStateChange((event, session) => {
        // Never await Supabase calls inside this callback (it holds the auth lock).
        setTimeout(() => callback(event, session), 0)
      })
      return () => data.subscription.unsubscribe()
    },
    async signUp({ email, password, partner1, partner2 }) {
      const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: { emailRedirectTo: `${origin}/auth/callback`, data: { partner1_name: partner1, partner2_name: partner2 } },
      })
      if (error) throw error
      return { needsConfirmation: !data.session }
    },
    async signIn({ email, password }) {
      const { error } = await supabase.auth.signInWithPassword({ email, password })
      if (error) throw error
    },
    async signOut() {
      const { error } = await supabase.auth.signOut({ scope: 'local' })
      if (error) {
        // Even offline, leaving must remove the session from this device.
        try {
          globalThis.localStorage?.removeItem(AUTH_STORAGE_KEY)
          globalThis.localStorage?.removeItem(`${AUTH_STORAGE_KEY}-code-verifier`)
        } catch { /* unavailable */ }
      }
    },
    async resendConfirmation(email) {
      const { error } = await supabase.auth.resend({ type: 'signup', email, options: { emailRedirectTo: `${origin}/auth/callback` } })
      if (error) throw error
    },
    async requestPasswordReset(email) {
      const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: `${origin}/update-password` })
      if (error) throw error
    },
    async updatePassword(password) {
      const { error } = await supabase.auth.updateUser({ password })
      if (error) throw error
    },
    async updateEmail(email) {
      const { error } = await supabase.auth.updateUser({ email }, { emailRedirectTo: `${origin}/auth/callback` })
      if (error) throw error
    },
  }

  const api = {
    async fetchWedding() {
      return call(supabase.from('weddings').select('id, partner1_name, partner2_name, photo_path, photo_updated_at').maybeSingle())
    },
    async updateWedding(id, patch) {
      return call(
        supabase.from('weddings').update(patch).eq('id', id)
          .select('id, partner1_name, partner2_name, photo_path, photo_updated_at').single(),
      )
    },
    async fetchDocument(weddingId, kind) {
      const row = await call(
        supabase.from('wedding_documents').select('data, revision').eq('wedding_id', weddingId).eq('kind', kind).single(),
      )
      return { data: row.data, revision: Number(row.revision) }
    },
    async fetchRevision(weddingId, kind) {
      const row = await call(
        supabase.from('wedding_documents').select('revision').eq('wedding_id', weddingId).eq('kind', kind).single(),
      )
      return Number(row.revision)
    },
    async saveDocument(weddingId, kind, data, schemaVersion, expectedRevision, keepBackup) {
      const result = await call(
        supabase.rpc('save_wedding_document', {
          p_wedding_id: weddingId,
          p_kind: kind,
          p_data: data,
          p_schema_version: schemaVersion,
          p_expected_revision: expectedRevision,
          p_keep_backup: keepBackup,
        }),
      )
      return result == null ? null : Number(result)
    },
    /** Uploads a prepared photo and points the wedding at it; the previous photo is removed. */
    async replacePhoto(wedding, { blob, type, ext }) {
      const path = `${wedding.id}/${crypto.randomUUID()}.${ext}`
      await call(supabase.storage.from(PHOTO_BUCKET).upload(path, blob, { contentType: type, cacheControl: '3600', upsert: false }))
      let updated
      try {
        updated = await api.updateWedding(wedding.id, { photo_path: path, photo_updated_at: new Date().toISOString() })
      } catch (err) {
        await supabase.storage.from(PHOTO_BUCKET).remove([path])
        throw err
      }
      if (wedding.photo_path && wedding.photo_path !== path) await supabase.storage.from(PHOTO_BUCKET).remove([wedding.photo_path])
      return updated
    },
    async removePhoto(wedding) {
      const updated = await api.updateWedding(wedding.id, { photo_path: null, photo_updated_at: new Date().toISOString() })
      if (wedding.photo_path) await supabase.storage.from(PHOTO_BUCKET).remove([wedding.photo_path])
      return updated
    },
    async signedPhotoUrl(path) {
      const data = await call(supabase.storage.from(PHOTO_BUCKET).createSignedUrl(path, SIGNED_URL_SECONDS))
      return data.signedUrl
    },
    async fetchBackup(weddingId, kind) {
      const row = await call(
        supabase.from('wedding_documents').select('backup_data, backup_at').eq('wedding_id', weddingId).eq('kind', kind).single(),
      )
      return { data: row.backup_data, at: row.backup_at }
    },
    /** Deletes the photos, then the account and (by cascade) all of its data. */
    async deleteAccount(wedding) {
      if (wedding?.id) {
        const files = await call(supabase.storage.from(PHOTO_BUCKET).list(wedding.id, { limit: 100 }))
        if (files.length > 0) await call(supabase.storage.from(PHOTO_BUCKET).remove(files.map((f) => `${wedding.id}/${f.name}`)))
      }
      await call(supabase.rpc('delete_my_account'))
      await auth.signOut()
    },
  }

  return { auth, api, client: supabase }
}

import { SyncError } from '../data/syncEngine.js'
import { createFakeCloud } from './fakeCloud.js'

const AUTH_KEY = 'wedding-budget:auth'

/**
 * In-memory stand-in for the Supabase runtime (auth + api) used by UI tests. Behaves like the
 * real one where it matters: unconfirmed e-mails cannot sign in, documents are conditional on
 * revisions (fake cloud), each user only reaches their own wedding.
 */
export function createFakeRuntime({ cloud = createFakeCloud() } = {}) {
  const users = new Map() // email → { id, email, password, confirmed, wedding }
  const listeners = new Set()
  let session = null
  let offline = false

  const emit = (event) => listeners.forEach((cb) => setTimeout(() => cb(event, session), 0))
  const fail = () => { if (offline) throw new SyncError('network') }
  const current = () => {
    if (!session) throw new SyncError('auth')
    return [...users.values()].find((u) => u.id === session.user.id)
  }
  const ownDoc = (wid) => {
    if (current().wedding.id !== wid) throw new SyncError('client', 'forbidden')
  }

  const runtime = {
    cloud,
    users,
    setOffline(value) { offline = value },
    addUser({ email, password = 'secret123', partner1 = 'רן', partner2 = 'עדי', confirmed = true, id }) {
      const userId = id ?? `user-${users.size + 1}`
      const user = { id: userId, email, password, confirmed, wedding: { id: `wedding-${userId}`, partner1_name: partner1, partner2_name: partner2, photo_path: null } }
      users.set(email, user)
      return user
    },
    /** Starts the app already signed in (as after a reload with a stored session). */
    signInDirectly(email) {
      const user = users.get(email)
      session = { user: { id: user.id, email: user.email } }
      localStorage.setItem(AUTH_KEY, JSON.stringify({ fake: true }))
    },
    auth: {
      async getSession() { return session },
      onAuthStateChange(cb) { listeners.add(cb); return () => listeners.delete(cb) },
      async signUp({ email, password, partner1, partner2 }) {
        fail()
        if (!users.has(email)) runtime.addUser({ email, password, partner1, partner2, confirmed: false })
        return { needsConfirmation: true }
      },
      async signIn({ email, password }) {
        fail()
        const user = users.get(email)
        if (!user || user.password !== password) throw Object.assign(new Error('Invalid login credentials'), { code: 'invalid_credentials' })
        if (!user.confirmed) throw Object.assign(new Error('Email not confirmed'), { code: 'email_not_confirmed' })
        session = { user: { id: user.id, email } }
        localStorage.setItem(AUTH_KEY, JSON.stringify({ fake: true }))
        emit('SIGNED_IN')
      },
      async signOut() {
        session = null
        localStorage.removeItem(AUTH_KEY)
        emit('SIGNED_OUT')
      },
      async resendConfirmation() { fail() },
      async requestPasswordReset() { fail() },
      async updatePassword(password) { current().password = password },
      async updateEmail() { fail() },
    },
    api: {
      async fetchWedding() { fail(); return { ...current().wedding } },
      async updateWedding(id, patch) {
        fail()
        const user = current()
        if (user.wedding.id !== id) throw new SyncError('client')
        Object.assign(user.wedding, patch)
        return { ...user.wedding }
      },
      async fetchDocument(wid, kind) { fail(); ownDoc(wid); return cloud.api.fetchDocument(wid, kind) },
      async fetchRevision(wid, kind) { fail(); ownDoc(wid); return cloud.api.fetchRevision(wid, kind) },
      async saveDocument(wid, ...rest) { fail(); ownDoc(wid); return cloud.api.saveDocument(wid, ...rest) },
      async replacePhoto(wedding, { ext }) {
        fail()
        const user = current()
        user.wedding.photo_path = `${wedding.id}/photo-${Date.now()}.${ext}`
        return { ...user.wedding }
      },
      async removePhoto() { fail(); const user = current(); user.wedding.photo_path = null; return { ...user.wedding } },
      async signedPhotoUrl(path) { return `https://example.test/signed/${path}` },
      async deleteAccount() {
        fail()
        const user = current()
        users.delete(user.email)
        await runtime.auth.signOut()
      },
    },
  }
  return runtime
}

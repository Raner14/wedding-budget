import { SyncError } from '../data/syncEngine.js'

/**
 * In-memory stand-in for the Supabase document API with the same semantics as the
 * `save_wedding_document` RPC: conditional on the revision, atomic, optional backup.
 * Several "devices" can share one cloud. `failNext` injects failures.
 */
export function createFakeCloud() {
  const docs = new Map()
  const failures = []
  const calls = { fetch: 0, fetchRevision: 0, save: 0 }

  const row = (wid, kind) => {
    const k = `${wid}:${kind}`
    if (!docs.has(k)) docs.set(k, { data: null, revision: 0, backup: null })
    return docs.get(k)
  }
  const maybeFail = async () => {
    await Promise.resolve()
    const kind = failures.shift()
    if (kind) throw new SyncError(kind)
  }

  const api = {
    async fetchDocument(wid, kind) {
      calls.fetch++
      await maybeFail()
      const r = row(wid, kind)
      return { data: structuredClone(r.data), revision: r.revision }
    },
    async fetchRevision(wid, kind) {
      calls.fetchRevision++
      await maybeFail()
      return row(wid, kind).revision
    },
    async saveDocument(wid, kind, data, schemaVersion, expectedRevision, keepBackup) {
      calls.save++
      await maybeFail()
      const r = row(wid, kind)
      if (r.revision !== expectedRevision) return null
      if (keepBackup && r.data != null) r.backup = r.data
      r.data = structuredClone(data)
      r.revision++
      return r.revision
    },
  }

  return {
    api,
    calls,
    row,
    /** Simulates another device saving. */
    write(wid, kind, data) {
      const r = row(wid, kind)
      r.data = structuredClone(data)
      r.revision++
    },
    failNext(kind, count = 1) {
      for (let i = 0; i < count; i++) failures.push(kind)
    },
  }
}

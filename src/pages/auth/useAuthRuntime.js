import { useEffect } from 'react'
import { useAccount } from '../../account/accountContext.js'

/** Account pages need Supabase: start loading it as soon as one is shown. */
export function useAuthRuntime() {
  const account = useAccount()
  const { ensureRuntime } = account
  useEffect(() => {
    ensureRuntime().catch(() => {})
  }, [ensureRuntime])
  return account
}

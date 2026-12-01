import { guestSources } from '../data/guestSource.js'

/** The documents currently in use: the account's (signed in) or this browser's (guest). */
export function currentDocs(account) {
  const engines = account.status === 'signed-in' ? account.engines : null
  return {
    budget: engines ? engines.budget.getSnapshot().doc : guestSources.budget.getDoc(),
    tasks: engines ? engines.tasks.getSnapshot().doc : guestSources.tasks.getDoc(),
  }
}

/** The page-facing sources for both documents (guest storage, or the account's engines). */
export function replaceDocs(account) {
  const engines = account.status === 'signed-in' ? account.engines : null
  return {
    budget: (doc) => (engines ? engines.budget.replaceWith(doc, { keepBackup: true }) : guestSources.budget.replace(doc)),
    tasks: (doc) => (engines ? engines.tasks.replaceWith(doc, { keepBackup: true }) : guestSources.tasks.replace(doc)),
  }
}

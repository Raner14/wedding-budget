/** Registered mode: a page's view of one sync engine, with the same shape as the guest source. */
import { createInitialState, toPersisted } from '../lib/budgetState.js'
import { createInitialTaskState, toPersistedTasks } from '../lib/taskState.js'

export function createAccountSource(engine, userId) {
  const isBudget = engine.kind === 'budget'
  return {
    key: `account:${userId}:${engine.kind}`,
    mode: 'account',
    kind: engine.kind,
    engine,
    loadState: () => {
      const { doc } = engine.getSnapshot()
      return isBudget ? createInitialState(doc) : createInitialTaskState(doc)
    },
    save: (state) => engine.update(isBudget ? toPersisted(state) : toPersistedTasks(state)),
    getDoc: () => engine.getSnapshot().doc,
    replace: (doc) => engine.replaceWith(doc, { keepBackup: true }),
    onRemoteChange: (listener) => engine.onRemoteChange(listener),
  }
}

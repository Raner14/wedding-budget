import { MAX_TASKS } from '../lib/taskState.js'

const normalizeTitle = (title) => title.trim().toLowerCase()

/** Account tasks plus this browser's tasks the account does not have yet (same id or title). */
export function mergeTaskLists(cloud, guest) {
  const ids = new Set(cloud.tasks.map((t) => t.id))
  const titles = new Set(cloud.tasks.map((t) => normalizeTitle(t.title)))
  const extra = guest.tasks.filter((t) => !ids.has(t.id) && !titles.has(normalizeTitle(t.title)))
  return { ...cloud, tasks: [...cloud.tasks, ...extra].slice(0, MAX_TASKS) }
}

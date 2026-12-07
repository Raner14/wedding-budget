import { useEffect, useReducer, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import Dock from '../components/Dock.jsx'
import Icon from '../components/Icon.jsx'
import SiteFooter from '../components/SiteFooter.jsx'
import UndoToast from '../components/UndoToast.jsx'
import TasksHeader from '../components/tasks/TasksHeader.jsx'
import TaskProgress from '../components/tasks/TaskProgress.jsx'
import TaskComposer from '../components/tasks/TaskComposer.jsx'
import TaskList from '../components/tasks/TaskList.jsx'
import { UNDO_TIMEOUT_MS } from '../components/undo.js'
import { isStorageAvailable } from '../lib/safeStorage.js'
import { markVisited } from '../lib/visitMarker.js'
import { createTask, MAX_TASKS, TASK_MESSAGES, taskActions, taskProgress, taskReducer } from '../lib/taskState.js'
import { useDocumentSource } from '../account/accountContext.js'
import DocumentState from '../components/DocumentState.jsx'
import BackupButton from '../account/BackupButton.jsx'
import './TasksPage.css'

export default function TasksPage() {
  const document = useDocumentSource('tasks')
  // Entering the app (as a guest or a couple) makes `/` skip the landing page next time.
  useEffect(() => { markVisited() }, [])
  if (document.status !== 'ready') {
    return (
      <div className="app-inner">
        <main id="main-content" tabIndex={-1} className="tasks-page">
          <TasksHeader />
          <DocumentState state={document} what="המשימות" />
        </main>
      </div>
    )
  }
  return <Tasks key={document.source.key} source={document.source} />
}

/** @param {{ source: object }} props  Where the tasks live: this browser (guest) or the account. */
function Tasks({ source }) {
  const isAccount = source.mode === 'account'
  const [state, dispatch] = useReducer(taskReducer, source, (s) => s.loadState())
  const { tasks } = state
  /** Only the most recent deletion can be undone. */
  const [pendingUndo, setPendingUndo] = useState(null)
  const [canSave] = useState(() => isAccount || isStorageAvailable())
  const listRef = useRef(null)

  useEffect(() => {
    source.save({ tasks })
  }, [source, tasks])

  // A newer version from elsewhere (another device, a restored backup) replaces the list.
  useEffect(() => source.onRemoteChange((doc) => {
    dispatch(taskActions.loaded(doc))
    setPendingUndo(null)
  }), [source])

  useEffect(() => {
    if (!pendingUndo) return undefined
    const timer = setTimeout(() => setPendingUndo(null), UNDO_TIMEOUT_MS)
    return () => clearTimeout(timer)
  }, [pendingUndo])

  const isFull = tasks.length >= MAX_TASKS

  /** @returns {string | null} An error message, or null when the task was added. */
  function handleAdd(rawTitle) {
    if (isFull) return TASK_MESSAGES.limit
    const result = createTask(rawTitle)
    if ('error' in result) return result.error
    dispatch(taskActions.added(result.task))
    return null
  }

  function handleDelete(task, index) {
    flushSync(() => {
      dispatch(taskActions.removed(task.id))
      setPendingUndo({ task, index })
    })
    // Keep keyboard users in place: the next row's delete button, or the composer.
    const buttons = listRef.current?.querySelectorAll('[data-role="delete-task"]') ?? []
    ;(buttons[index] ?? buttons[index - 1] ?? document.getElementById('new-task'))?.focus()
  }

  function handleUndo() {
    if (!pendingUndo) return
    const { task, index } = pendingUndo
    flushSync(() => {
      dispatch(taskActions.restored(task, index))
      setPendingUndo(null)
    })
    // The restored task is back at `index` in the freshly rendered list.
    listRef.current?.querySelectorAll('input[type="checkbox"]')[index]?.focus()
  }

  return (
    <>
      <div className="app-inner">
        <main id="main-content" tabIndex={-1} className="tasks-page">
          <TasksHeader />
          <TaskProgress progress={taskProgress(tasks)} />
          <TaskComposer onAdd={handleAdd} isFull={isFull} />
          <TaskList
            ref={listRef}
            tasks={tasks}
            onToggle={(id) => dispatch(taskActions.toggled(id))}
            onRename={(id, title) => dispatch(taskActions.renamed(id, title))}
            onDelete={handleDelete}
          />
        </main>

        <SiteFooter>
          {!canSave && (
            <div className="alert alert-warn storage-warning" role="alert">
              <Icon name="warning" strokeWidth={2} />
              <p>הדפדפן לא מאפשר לשמור נתונים, ולכן המשימות יימחקו ברענון הדף.</p>
            </div>
          )}
          <p>{isAccount ? 'המשימות נשמרות בחשבון שלכם ומסונכרנות בין המכשירים.' : 'המשימות נשמרות רק בדפדפן שלכם, לא נשלחות לשום שרת ולא מסתנכרנות אוטומטית בין מכשירים.'}</p>
          <div className="footer-actions"><BackupButton /></div>
        </SiteFooter>
      </div>

      <Dock>
        {pendingUndo && (
          <UndoToast
            key={pendingUndo.task.id}
            message={`המשימה „${pendingUndo.task.title}” נמחקה`}
            onUndo={handleUndo}
            onClose={() => setPendingUndo(null)}
          />
        )}
      </Dock>
    </>
  )
}

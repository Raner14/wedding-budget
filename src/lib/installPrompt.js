/**
 * Home-screen installation helpers (PWA phase 1: no service worker).
 *
 * Chrome on Android/desktop fires `beforeinstallprompt` when the site is installable. We only
 * keep a reference to it, so the optional install-help dialog can offer an "install" button.
 * We do NOT call preventDefault(): the browser's own install UI stays exactly as it is.
 * Safari (iPhone) never fires the event, and Chrome may not fire it either — the dialog always
 * shows manual instructions and never depends on it.
 *
 * Nothing here reads or writes storage, and nothing is sent anywhere.
 */

let deferred = null
const listeners = new Set()

function notify() {
  for (const listener of listeners) listener()
}

/** Called once at start-up (src/main.jsx). Safe to call more than once and outside a browser. */
export function listenForInstallPrompt(target = globalThis.window) {
  if (!target?.addEventListener || target.__installPromptListening) return
  target.__installPromptListening = true
  target.addEventListener('beforeinstallprompt', (event) => {
    deferred = event
    notify()
  })
  target.addEventListener('appinstalled', () => {
    deferred = null
    notify()
  })
}

/** Whether the browser offered a native install prompt that has not been used yet. */
export function canPromptInstall() {
  return deferred != null && typeof deferred.prompt === 'function'
}

/** Subscribe to changes of `canPromptInstall()`; returns the unsubscribe function. */
export function subscribeInstallPrompt(listener) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/**
 * Shows the browser's own install prompt (only after a user click). Resolves to 'accepted',
 * 'dismissed' or 'unavailable'. A prompt can be used once; afterwards the button disappears.
 */
export async function promptInstall() {
  const event = deferred
  if (!event || typeof event.prompt !== 'function') return 'unavailable'
  deferred = null
  notify()
  try {
    await event.prompt()
    const choice = await event.userChoice
    return choice?.outcome === 'accepted' ? 'accepted' : 'dismissed'
  } catch {
    return 'unavailable'
  }
}

/** True when the site is already running as an installed home-screen app. */
export function isStandalone(win = globalThis.window) {
  if (!win) return false
  if (win.navigator?.standalone === true) return true // iOS Safari
  try {
    return win.matchMedia?.('(display-mode: standalone)')?.matches === true
  } catch {
    return false
  }
}

/**
 * True only inside an app added to the iPhone/iPad home screen: `navigator.standalone` exists
 * only in iOS Safari, and is true only in the home-screen app. Its storage is separate from
 * Safari, where e-mail links open.
 */
export function isIosHomeScreenApp(win = globalThis.window) {
  return win?.navigator?.standalone === true
}

/** Test helper: forget any captured prompt. */
export function resetInstallPromptForTests() {
  deferred = null
  notify()
}

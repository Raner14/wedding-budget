import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderApp } from './test/renderApp.jsx'
import { SAMPLES, seedBudgetV3 } from './test/helpers.js'
import {
  canPromptInstall, isStandalone, listenForInstallPrompt, promptInstall, resetInstallPromptForTests,
} from './lib/installPrompt.js'

const dump = () => Object.fromEntries(Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i)).map((k) => [k, localStorage.getItem(k)]))
const footer = () => within(document.querySelector('.site-footer'))

/** A stand-in for Chrome's BeforeInstallPromptEvent. */
function fakePromptEvent(outcome = 'accepted') {
  const event = new Event('beforeinstallprompt')
  event.prompt = vi.fn(() => Promise.resolve())
  event.userChoice = Promise.resolve({ outcome })
  vi.spyOn(event, 'preventDefault')
  return event
}

listenForInstallPrompt(window)
afterEach(() => resetInstallPromptForTests())

describe('install help (home screen, no service worker)', () => {
  it('is offered from the footer on the landing page, calculator and tasks, and opens only when clicked', async () => {
    for (const path of ['/welcome', '/budget', '/tasks']) {
      const view = renderApp(path)
      expect(footer().getByRole('button', { name: 'הוספה למסך הבית' })).toBeTruthy()
      expect(screen.queryByRole('dialog')).toBeNull() // no automatic popup
      view.unmount()
    }
  })

  it('explains Android, iPhone, the separate iPhone storage with export/restore steps, and e-mail links — without touching data', async () => {
    seedBudgetV3(SAMPLES.profit)
    const user = userEvent.setup()
    renderApp('/budget')
    const before = dump()
    await user.click(footer().getByRole('button', { name: 'הוספה למסך הבית' }))
    const dialog = await screen.findByRole('dialog', { name: 'הוספה למסך הבית' })
    const t = dialog.textContent.replace(/\s+/g, ' ')
    for (const fact of [
      'זה לא חובה', 'צריך חיבור לאינטרנט',
      'שומרת נתונים בנפרד מ־Safari', 'לא יופיע בה מעצמו', '„הורדת קובץ גיבוי”', '„בחירת קובץ גיבוי”', '„שימוש ללא חשבון”',
      'הנתונים בדפדפן לא נמחקים', 'נכנסים באפליקציה עם המייל והסיסמה', 'כדאי לשמור קובץ גיבוי לפני ההתקנה',
      '„הוספה למסך הבית” או „התקנת אפליקציה”', 'כפתור השיתוף', 'יכולים להשתנות מעט בין גרסאות iOS',
      'נפתחים ב־Safari ולא באפליקציה', 'בקשו את הקישור מ־Safari',
    ]) expect(t).toContain(fact)
    // No offline promise, and no install button unless the browser offered one.
    expect(t).not.toMatch(/אופליין|offline|בלי אינטרנט|ללא אינטרנט/i)
    expect(within(dialog).queryByRole('button', { name: 'התקנה' })).toBeNull()
    await user.click(within(dialog).getAllByRole('button', { name: 'סגירה' })[0])
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(dump()).toEqual(before)
  })

  it('shows "התקנה" only when Chrome offered a prompt, calls it only on click, and never suppresses the browser UI', async () => {
    const user = userEvent.setup()
    renderApp('/budget')
    const event = fakePromptEvent('accepted')
    act(() => { window.dispatchEvent(event) })
    expect(event.preventDefault).not.toHaveBeenCalled()
    expect(event.prompt).not.toHaveBeenCalled()
    expect(canPromptInstall()).toBe(true)

    await user.click(footer().getByRole('button', { name: 'הוספה למסך הבית' }))
    const dialog = await screen.findByRole('dialog')
    expect(event.prompt).not.toHaveBeenCalled()
    await user.click(within(dialog).getByRole('button', { name: 'התקנה' }))
    expect(event.prompt).toHaveBeenCalledTimes(1)
    expect(await within(dialog).findByRole('status')).toBeTruthy()
    // A prompt can be used once.
    expect(within(dialog).queryByRole('button', { name: 'התקנה' })).toBeNull()
    expect(within(dialog).getByText(/תפריט/)).toBeTruthy()
  })

  it('hides the footer entry inside the installed app', () => {
    const original = window.matchMedia
    window.matchMedia = (query) => ({ matches: query === '(display-mode: standalone)', media: query, addEventListener() {}, removeEventListener() {} })
    try {
      expect(isStandalone(window)).toBe(true)
      renderApp('/budget')
      expect(footer().queryByRole('button', { name: 'הוספה למסך הבית' })).toBeNull()
    } finally {
      window.matchMedia = original
    }
  })
})

describe('installPrompt helpers', () => {
  it('report "unavailable" without a prompt, and handle a dismissed or failing prompt', async () => {
    expect(await promptInstall()).toBe('unavailable')
    window.dispatchEvent(fakePromptEvent('dismissed'))
    expect(await promptInstall()).toBe('dismissed')
    const broken = fakePromptEvent()
    broken.prompt = vi.fn(() => Promise.reject(new Error('already shown')))
    window.dispatchEvent(broken)
    expect(await promptInstall()).toBe('unavailable')
  })

  it('forget the prompt after the app is installed', () => {
    window.dispatchEvent(fakePromptEvent())
    expect(canPromptInstall()).toBe(true)
    window.dispatchEvent(new Event('appinstalled'))
    expect(canPromptInstall()).toBe(false)
  })

  it('detect iOS standalone and work without a window', () => {
    expect(isStandalone({ navigator: { standalone: true } })).toBe(true)
    expect(isStandalone({ navigator: {}, matchMedia: () => ({ matches: false }) })).toBe(false)
    expect(isStandalone(undefined)).toBe(false)
  })
})

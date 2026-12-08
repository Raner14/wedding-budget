import { describe, expect, it } from 'vitest'
import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderApp } from './test/renderApp.jsx'
import { createFakeRuntime } from './test/fakeRuntime.js'
import { SAMPLES, seedBudgetV3 } from './test/helpers.js'
import { LEGAL } from './legal/legalInfo.js'

const h1 = () => screen.getByRole('heading', { level: 1 })
const dump = () => Object.fromEntries(Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i)).map((k) => [k, localStorage.getItem(k)]))
const text = () => document.body.textContent.replace(/\s+/g, ' ')
/** Words that must never reach a published legal text. */
const UNFINISHED = /TODO|TBD|XXX|lorem|\[.*?(שם|כתובת|מייל|תאריך).*?\]/i

describe('Legal facts', () => {
  it('are complete — no placeholders in the controller, contact, date or region', () => {
    expect(LEGAL.controller).toBe('Ran Erez')
    expect(LEGAL.contactEmail).toMatch(/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/)
    expect(LEGAL.effectiveDate).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    expect(LEGAL.supabaseRegion).toContain('eu-west-1')
    expect(JSON.stringify(LEGAL)).not.toMatch(UNFINISHED)
  })
})

describe.each([
  ['/privacy', 'מדיניות הפרטיות', 'מדיניות הפרטיות · מתחתנים בראש שקט'],
  ['/terms', 'תנאי השימוש', 'תנאי השימוש · מתחתנים בראש שקט'],
])('%s', (path, title, documentTitle) => {
  it('renders the full page in Hebrew, with the operator and contact details and no placeholders', async () => {
    renderApp(path)
    expect((await screen.findByRole('heading', { level: 1, name: title })).id).toBe('page-title')
    expect(document.title).toBe(documentTitle)
    expect(screen.getByRole('main').id).toBe('main-content')
    expect(screen.getAllByRole('heading', { level: 2 }).length).toBeGreaterThanOrEqual(8)
    expect(text()).toContain(LEGAL.controller)
    expect(screen.getAllByRole('link', { name: LEGAL.contactEmail })[0].getAttribute('href')).toBe(`mailto:${LEGAL.contactEmail}`)
    expect(text()).toContain('בתוקף מ־8.12.2026')
    expect(text()).not.toMatch(UNFINISHED)
  })

  it('works with accounts enabled, and touches no stored data', async () => {
    seedBudgetV3(SAMPLES.profit)
    localStorage.setItem('other-app:state', '{"keep":true}')
    const before = dump()
    renderApp(path, { runtime: createFakeRuntime() })
    expect(await screen.findByRole('heading', { level: 1, name: title })).toBeTruthy()
    expect(dump()).toEqual(before)
  })
})

describe('Privacy policy content', () => {
  it('describes what the site actually does: guest storage, the providers, the region, retention and rights', async () => {
    renderApp('/privacy')
    await screen.findByRole('heading', { level: 1, name: 'מדיניות הפרטיות' })
    const t = text()
    for (const fact of [
      'הנתונים נשמרים רק בדפדפן שלכם', // guest mode
      'Supabase', 'אירלנד (eu-west-1)', 'Vercel', 'fonts.googleapis.com', 'fonts.gstatic.com', // providers + transfers
      'אין חובה לפי חוק למסור לנו מידע', // mandatory vs voluntary
      'עותק גיבוי אחד', 'אנחנו לא שומרים גיבויים נוספים משלנו', 'גיבויים פנימיים ורישומים טכניים', 'ייתכן שהמידע לא יימחק מהם מיד', // retention, no absolutes
      'לעיין במידע', 'לתקן', 'למחוק', 'אם אין לכם יותר גישה לחשבון', // rights + the route for locked-out users
      'בלי פרטי המצלמה ובלי מיקום', 'קישור זמני שתוקפו עד שעה', // the private photo
      'Google Gmail', 'שרת הדואר של Gmail', 'כתובת המייל של הנמען', 'נפרד מ־Google Fonts', // e-mail delivery (Custom SMTP)
      'עשויים להישמר בתיבת הדואר של חשבון ה־Gmail', 'הם לא נמחקים אוטומטית כשמוחקים את החשבון', // copies in the Sent folder
    ]) expect(t).toContain(fact)
    // Gmail SMTP and Google Fonts are listed as two separate providers.
    const items = [...document.querySelectorAll('.legal-doc li')].map((li) => li.textContent)
    expect(items.filter((x) => x.startsWith('Google Gmail'))).toHaveLength(1)
    expect(items.filter((x) => x.startsWith('Google Fonts'))).toHaveLength(1)
    // No promises the site cannot keep.
    expect(t).not.toMatch(/מאובטח לחלוטין|מובטח ש|לעולם לא ידלוף|100%/)
    expect(t).toContain('אנחנו לא יכולים להבטיח')
  })

  it('links out to the providers\' own privacy policies in a new tab', async () => {
    renderApp('/privacy')
    await screen.findByRole('heading', { level: 1, name: 'מדיניות הפרטיות' })
    for (const name of ['מדיניות הפרטיות של Supabase', 'מדיניות הפרטיות של Vercel', 'מדיניות הפרטיות של Google']) {
      for (const link of screen.getAllByRole('link', { name })) {
        expect(link.getAttribute('href')).toMatch(/^https:\/\//)
        expect(link.getAttribute('target')).toBe('_blank')
        expect(link.getAttribute('rel')).toContain('noreferrer')
      }
    }
  })
})

describe('Terms of use content', () => {
  it('covers estimates, availability, data export/deletion, liability within the law and discontinuation', async () => {
    renderApp('/terms')
    await screen.findByRole('heading', { level: 1, name: 'תנאי השימוש' })
    const t = text()
    for (const fact of ['הערכות', 'לא מתחייבים לזמינות רציפה', 'להוריד אותו כקובץ', 'ככל שהדין מאפשר', 'אין בתנאים האלה כדי לגרוע מזכות שעומדת לכם לפי דין', 'נודיע מראש']) {
      expect(t).toContain(fact)
    }
    // No blanket exclusion of all liability, and no claim of owning third-party components.
    expect(t).not.toMatch(/אין לנו אחריות לנזק|שייכים למפעיל האתר/)
    expect(t).toContain('שייכים לבעליהם')
  })
})

describe('Links to the legal pages', () => {
  it('the footer links to both pages from the calculator, tasks and the landing page', async () => {
    const user = userEvent.setup()
    for (const path of ['/budget', '/tasks', '/welcome']) {
      const view = renderApp(path)
      const footer = within(document.querySelector('.site-footer'))
      expect(footer.getByRole('link', { name: 'מדיניות הפרטיות' }).getAttribute('href')).toBe('/privacy')
      expect(footer.getByRole('link', { name: 'תנאי השימוש' }).getAttribute('href')).toBe('/terms')
      view.unmount()
    }
    renderApp('/budget')
    await user.click(within(document.querySelector('.site-footer')).getByRole('link', { name: 'מדיניות הפרטיות' }))
    expect((await screen.findByRole('heading', { level: 1 })).textContent).toBe('מדיניות הפרטיות')
    await user.click(screen.getByRole('link', { name: 'תנאי השימוש' }))
    expect((await screen.findByRole('heading', { level: 1 })).textContent).toBe('תנאי השימוש')
    await user.click(screen.getByRole('link', { name: 'חזרה לאתר' }))
    expect(h1().textContent).toBe('החתונה שלכם, הכל במקום אחד')
  })

  it('the login and password-reset pages link to the privacy policy', async () => {
    for (const path of ['/login', '/reset-password']) {
      const view = renderApp(path, { runtime: createFakeRuntime() })
      expect((await screen.findByRole('link', { name: 'מדיניות הפרטיות' })).getAttribute('href')).toBe('/privacy')
      view.unmount()
    }
  })
})

describe('Sign-up privacy notice (section 11)', () => {
  it('is shown in the form, before the submit button, with every required item and links', async () => {
    renderApp('/signup', { runtime: createFakeRuntime() })
    const notice = await screen.findByRole('complementary', { name: 'מה עושים עם הפרטים' })
    const t = notice.textContent.replace(/\s+/g, ' ')
    expect(t).toContain('משמש לכניסה, לאימות החשבון ולאיפוס סיסמה') // purpose
    expect(t).toContain('אין חובה לפי חוק למסור את הפרטים') // mandatory or voluntary
    expect(t).toContain('אי אפשר לפתוח חשבון, אבל אפשר להמשיך להשתמש באתר בלי חשבון') // consequence
    expect(t).toContain(`האחראי על המידע הוא ${LEGAL.controller}`) // controller
    expect(within(notice).getByRole('link', { name: LEGAL.contactEmail }).getAttribute('href')).toBe(`mailto:${LEGAL.contactEmail}`)
    expect(t).toContain('Supabase, בשרתים באירלנד') // who receives it and why
    expect(t).toContain('מיילי המערכת נשלחים דרך Google Gmail')
    expect(t).toContain('זכות לעיין במידע ולבקש לתקן אותו') // rights (sections 13–14)
    expect(within(notice).getByRole('link', { name: 'מדיניות הפרטיות' }).getAttribute('href')).toBe('/privacy')
    expect(within(notice).getByRole('link', { name: 'תנאי השימוש' }).getAttribute('href')).toBe('/terms')
    // In the form, before the submit button — no consent checkbox was added.
    const form = notice.closest('form')
    const submit = within(form).getByRole('button', { name: 'יצירת חשבון' })
    expect(notice.compareDocumentPosition(submit) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(within(form).queryByRole('checkbox')).toBeNull()
  })

  it('sign-up still works and still ends on the e-mail verification screen with the spam tip', async () => {
    const user = userEvent.setup()
    const runtime = createFakeRuntime()
    renderApp('/signup', { runtime })
    await user.type(await screen.findByLabelText('השם שלך'), 'רן')
    await user.type(screen.getByLabelText('השם של בן/בת הזוג'), 'עדי')
    await user.type(screen.getByLabelText('אימייל'), 'new@example.test')
    await user.type(screen.getByLabelText('סיסמה'), 'longer123')
    await user.click(screen.getByRole('button', { name: 'יצירת חשבון' }))
    expect(await screen.findByRole('heading', { name: /נשאר רק לאמת את כתובת המייל!/ })).toBeTruthy()
    expect(screen.getByRole('complementary', { name: 'לא מצאתם את המייל?' })).toBeTruthy()
    expect(runtime.users.get('new@example.test')).toMatchObject({ confirmed: false })
  })
})

describe('Account page — privacy rights', () => {
  function signedIn() {
    const runtime = createFakeRuntime()
    runtime.addUser({ email: 'couple@example.test' })
    runtime.signInDirectly('couple@example.test')
    localStorage.setItem('wedding-budget:account:user-1:import-handled', '{"at":1}')
    return runtime
  }

  it('explains the rights and the contact route, and keeps backup and deletion in place', async () => {
    renderApp('/account', { runtime: signedIn() })
    const section = (await screen.findByRole('heading', { level: 2, name: 'הפרטיות שלכם' })).closest('section')
    expect(within(section).getByRole('link', { name: LEGAL.contactEmail })).toBeTruthy()
    expect(within(section).getByRole('link', { name: 'מדיניות הפרטיות' }).getAttribute('href')).toBe('/privacy')
    expect(section.textContent).toContain('אם אין לכם גישה לחשבון')
    expect(screen.getByRole('heading', { level: 2, name: 'גיבוי ושחזור' })).toBeTruthy()
    const danger = screen.getByRole('heading', { level: 2, name: 'מחיקת החשבון' }).closest('section')
    expect(danger.textContent).toContain('אי אפשר לבטל את המחיקה')
    expect(within(danger).getByRole('button', { name: /מחיקת החשבון/ })).toBeTruthy()
  })
})

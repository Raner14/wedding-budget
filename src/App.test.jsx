import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { cwd } from 'node:process'
import { describe, expect, it } from 'vitest'
import { fireEvent, screen } from '@testing-library/react'
import { renderApp } from './test/renderApp.jsx'
import { FONTS_URL, loadFonts } from './fonts.js'

describe('App shell', () => {
  it('renders the Hebrew main heading', () => {
    renderApp()
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('מתחתנים בראש שקט')
  })
})

describe('Hero', () => {
  it('shows the public wedding artwork, never a personal photo', () => {
    renderApp()
    const art = screen.getByTestId('brand-illustration')
    const img = art.querySelector('img')
    expect(img.getAttribute('alt')).toBe('') // decorative
    expect(img.getAttribute('width')).toBe('800') // intrinsic size reserved: no layout shift
    expect(img.getAttribute('height')).toBe('600')
    expect(img.getAttribute('src')).not.toMatch(/\/images\/couple-/)
    expect(screen.queryByRole('img', { name: /הזוג שמאחורי האתר/ })).toBeNull()
    expect(screen.queryByText('נבנה באהבה, לקראת החתונה שלנו')).toBeNull()
  })

  it('only references image files that exist (no broken assets)', () => {
    for (const path of ['/budget', '/tasks', '/welcome']) {
      const view = renderApp(path)
      const urls = [...document.querySelectorAll('img[src], img[srcset], source[srcset]')].flatMap((el) => [
        el.getAttribute('src'),
        ...(el.getAttribute('srcset') ?? '').split(',').map((c) => c.trim().split(' ')[0]),
      ]).filter(Boolean)
      expect(urls.length).toBeGreaterThan(0)
      for (const url of urls) {
        expect(url, `${path} still references a personal photo`).not.toMatch(/couple-/)
        // Bundled assets resolve from the project root in tests; everything else must be in public/.
        const file = url.startsWith('/src/') ? resolve(cwd(), url.slice(1).split('?')[0]) : resolve(cwd(), 'public', url.slice(1))
        expect(existsSync(file), `missing ${url} (${path})`).toBe(true)
      }
      view.unmount()
    }
  })

  it('the default artwork is the original, self-contained illustration (no scripts or external references)', () => {
    const svg = readFileSync(resolve(cwd(), 'src/assets/brand/wedding-couple.svg'), 'utf8')
    expect(svg).toMatch(/^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" viewBox="0 0 800 600"/)
    expect(svg).not.toMatch(/<script|foreignObject|<image|href=|\son[a-z]+=|url\((?!#)|<text/i)
  })

  it('falls back to a decorative placeholder when the artwork cannot load', () => {
    renderApp()
    const art = screen.getByTestId('brand-illustration')
    fireEvent.error(art.querySelector('img'))
    expect(art.querySelector('img')).toBeNull()
    expect(art.getAttribute('data-art')).toBe('fallback')
    expect(art.querySelector('.brand-art-fallback')).toBeTruthy()
  })

  it('links the call to action to the calculator', () => {
    renderApp()
    const cta = screen.getByRole('link', { name: 'בואו נחשב את החתונה שלנו' })
    expect(cta.getAttribute('href')).toBe('#calculator')
  })

  it('is visible without IntersectionObserver (no hidden content in tests or old browsers)', () => {
    const { container } = renderApp()
    const reveals = container.querySelectorAll('.reveal')
    expect(reveals.length).toBeGreaterThan(0)
    reveals.forEach((el) => expect(el.classList.contains('is-visible')).toBe(true))
  })
})

describe('index.html', () => {
  const html = readFileSync(resolve(cwd(), 'index.html'), 'utf8')

  it('declares Hebrew RTL on the root element', () => {
    expect(html).toMatch(/<html lang="he" dir="rtl">/)
  })

  const head = new DOMParser().parseFromString(html, 'text/html').head
  const meta = (attr, name) => head.querySelector(`meta[${attr}="${name}"]`)?.getAttribute('content')
  const SITE = 'https://wedding-budget-sigma.vercel.app/'

  it('has the product title and an accurate description', () => {
    expect(html).toContain('<title>מתחתנים בראש שקט · החתונה שלכם, הכל במקום אחד</title>')
    expect(meta('name', 'description')).toMatch(/התקציב, התשלומים, המשימות/)
    expect(html).toContain(`<link rel="canonical" href="${SITE}" />`)
  })

  it('has complete Open Graph and Twitter/X card metadata with an absolute image URL', () => {
    expect(meta('property', 'og:type')).toBe('website')
    expect(meta('property', 'og:locale')).toBe('he_IL')
    expect(meta('property', 'og:url')).toBe(SITE)
    expect(meta('property', 'og:title')).toBe('מתחתנים בראש שקט · החתונה שלכם, הכל במקום אחד')
    expect(meta('property', 'og:description')).toBeTruthy()
    expect(meta('property', 'og:image')).toBe(`${SITE}og-image.jpg`)
    expect(meta('property', 'og:image:width')).toBe('1200')
    expect(meta('property', 'og:image:height')).toBe('630')
    expect(meta('property', 'og:image:alt')).toBeTruthy()
    expect(meta('name', 'twitter:card')).toBe('summary_large_image')
    expect(meta('name', 'twitter:image')).toBe(meta('property', 'og:image'))
    expect(meta('name', 'twitter:title')).toBe(meta('property', 'og:title'))
  })

  it('ships the preview image it advertises: a 1200×630 JPEG under 300 KB in public/', () => {
    const jpg = readFileSync(resolve(cwd(), 'public/og-image.jpg'))
    expect(jpg.length).toBeLessThan(300 * 1024)
    expect(jpg[0]).toBe(0xff)
    expect(jpg[1]).toBe(0xd8)
    // Find the start-of-frame marker for the pixel size.
    let i = 2
    while (i < jpg.length && !(jpg[i] === 0xff && jpg[i + 1] >= 0xc0 && jpg[i + 1] <= 0xc2)) i += 2 + jpg.readUInt16BE(i + 2)
    expect({ height: jpg.readUInt16BE(i + 5), width: jpg.readUInt16BE(i + 7) }).toEqual({ width: 1200, height: 630 })
  })

  it('links a valid web manifest that reuses the existing icon', () => {
    expect(html).toContain('<link rel="manifest" href="/manifest.webmanifest" />')
    const manifest = JSON.parse(readFileSync(resolve(cwd(), 'public/manifest.webmanifest'), 'utf8'))
    expect(manifest).toMatchObject({ lang: 'he', dir: 'rtl', start_url: '/' })
    expect(manifest.icons.map((icon) => icon.src)).toContain('/favicon.svg')
    expect(html).toContain('<link rel="icon" type="image/svg+xml" href="/favicon.svg" />')
  })

  it('never references a personal photo, and public/ holds none', () => {
    expect(html).not.toMatch(/couple/i)
    const walk = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(resolve(dir, e.name)) : [e.name]))
    expect(walk(resolve(cwd(), 'public')).filter((name) => /couple/i.test(name))).toEqual([])
    for (const file of ['src/components/Hero.jsx', 'src/components/tasks/TasksHeader.jsx', 'src/pages/LandingPage.jsx']) {
      expect(readFileSync(resolve(cwd(), file), 'utf8'), file).not.toMatch(/\/images\/couple-/)
    }
  })

  it('preconnects to the font hosts but does not block rendering on the font stylesheet', () => {
    expect(html).toContain('<link rel="preconnect" href="https://fonts.googleapis.com" />')
    expect(html).not.toContain('fonts.googleapis.com/css2')
  })
})

describe('fonts', () => {
  it('requests only the approved families and the weights the CSS uses', () => {
    expect(FONTS_URL).toContain('family=Frank+Ruhl+Libre:wght@500;700')
    expect(FONTS_URL).toContain('family=Heebo:wght@400;500;600;700')
    expect(FONTS_URL).toContain('display=swap')
  })

  it('adds the stylesheet once', () => {
    loadFonts()
    loadFonts()
    const links = document.querySelectorAll('link[data-app-fonts]')
    expect(links).toHaveLength(1)
    expect(links[0].getAttribute('href')).toBe(FONTS_URL)
    expect(links[0].rel).toBe('stylesheet')
    links.forEach((l) => l.remove())
  })
})

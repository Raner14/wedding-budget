import { readdirSync, readFileSync, existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { cwd } from 'node:process'
import { describe, expect, it } from 'vitest'

/** PWA phase 1: installable to the home screen, with no service worker and no offline caching. */
const root = cwd()
const manifest = JSON.parse(readFileSync(resolve(root, 'public/manifest.webmanifest'), 'utf8'))
const html = readFileSync(resolve(root, 'index.html'), 'utf8')
const publicFile = (src) => resolve(root, 'public', src.replace(/^\//, ''))

/** Width and height from a PNG's IHDR chunk. */
function pngSize(file) {
  const png = readFileSync(file)
  expect(png.subarray(1, 4).toString('ascii')).toBe('PNG')
  return { width: png.readUInt32BE(16), height: png.readUInt32BE(20) }
}

describe('web app manifest', () => {
  it('has the installation metadata, in Hebrew and right-to-left', () => {
    expect(manifest).toMatchObject({
      id: '/', name: 'מתחתנים בראש שקט', short_name: 'בראש שקט', lang: 'he', dir: 'rtl',
      start_url: '/', scope: '/', display: 'standalone', theme_color: '#FFFBF5', background_color: '#FFFBF5',
    })
    // Only standard members; nothing that implies offline support or extra permissions.
    const allowed = ['id', 'name', 'short_name', 'description', 'lang', 'dir', 'start_url', 'scope', 'display', 'background_color', 'theme_color', 'icons']
    expect(Object.keys(manifest).filter((key) => !allowed.includes(key))).toEqual([])
  })

  it('starts at "/" inside its scope, on the same origin, so the existing landing/calculator choice still decides', () => {
    const origin = 'https://example.test'
    const start = new URL(manifest.start_url, origin)
    const scope = new URL(manifest.scope, origin)
    expect(start.origin).toBe(origin)
    expect(scope.origin).toBe(origin)
    expect(start.href.startsWith(scope.href)).toBe(true)
    expect(start.pathname).toBe('/')
    expect(start.search).toBe('')
  })

  it('every icon exists, PNGs have the declared size, and 192, 512 and a maskable 512 are present', () => {
    for (const icon of manifest.icons) {
      expect(existsSync(publicFile(icon.src)), icon.src).toBe(true)
      if (icon.type === 'image/png') {
        const [w, h] = icon.sizes.split('x').map(Number)
        expect(pngSize(publicFile(icon.src)), icon.src).toEqual({ width: w, height: h })
      }
    }
    const png = (size, purpose) => manifest.icons.some((i) => i.type === 'image/png' && i.sizes === size && i.purpose === purpose)
    expect(png('192x192', 'any')).toBe(true)
    expect(png('512x512', 'any')).toBe(true)
    expect(png('512x512', 'maskable')).toBe(true)
  })
})

describe('index.html install metadata', () => {
  it('links the manifest, a 180×180 Apple touch icon and a short home-screen title', () => {
    expect(html).toContain('<link rel="manifest" href="/manifest.webmanifest" />')
    expect(html).toContain('<link rel="apple-touch-icon" href="/apple-touch-icon.png" />')
    expect(pngSize(publicFile('/apple-touch-icon.png'))).toEqual({ width: 180, height: 180 })
    expect(html).toContain('<meta name="apple-mobile-web-app-title" content="בראש שקט" />')
    expect(html).toContain('<meta name="theme-color" content="#FFFBF5" />')
  })
})

describe('no service worker, no offline caching', () => {
  it('nothing in the app registers a service worker or depends on a PWA/caching library', () => {
    const walk = (dir) => readdirSync(dir, { withFileTypes: true })
      .flatMap((e) => (e.isDirectory() ? walk(resolve(dir, e.name)) : [resolve(dir, e.name)]))
    const sources = [...walk(resolve(root, 'src')), resolve(root, 'index.html'), resolve(root, 'vite.config.js')]
      .filter((file) => /\.(jsx?|html)$/.test(file) && !file.endsWith('pwa.test.js'))
    for (const file of sources) {
      expect(readFileSync(file, 'utf8'), file).not.toMatch(/serviceWorker\s*\.\s*register|workbox|vite-plugin-pwa|caches\s*\.\s*open/)
    }
    const pkg = JSON.parse(readFileSync(resolve(root, 'package.json'), 'utf8'))
    const deps = Object.keys({ ...pkg.dependencies, ...pkg.devDependencies })
    expect(deps.filter((d) => /workbox|pwa/i.test(d))).toEqual([])
    expect(readdirSync(resolve(root, 'public')).filter((f) => /^(sw|service-worker)\.js$/.test(f))).toEqual([])
  })
})

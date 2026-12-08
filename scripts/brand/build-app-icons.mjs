#!/usr/bin/env node
/**
 * Builds the home-screen icons from the site's existing favicon (public/favicon.svg), so the
 * installed app uses the same mark as the browser tab. Rendered with Playwright's Chromium
 * (already a dev dependency) — no new tooling, no third-party artwork.
 *
 *   node scripts/brand/build-app-icons.mjs
 *
 * Output:
 *   public/icons/icon-192.png           192×192, purpose "any" (the favicon as is, transparent corners)
 *   public/icons/icon-512.png           512×512, purpose "any"
 *   public/icons/icon-maskable-512.png  512×512, purpose "maskable": full-bleed background, the mark
 *                                       inside the 80% safe zone so any mask shape keeps it whole
 *   public/apple-touch-icon.png         180×180, full-bleed (iOS rounds the corners itself and
 *                                       would turn transparent corners black)
 */
import { mkdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { chromium } from '@playwright/test'

const root = resolve(import.meta.dirname, '../..')
const favicon = readFileSync(resolve(root, 'public/favicon.svg'), 'utf8')
const BACKGROUND = '#FDF3F1' // the favicon's own tile colour

/** The favicon's drawing, without its outer <svg> element. */
const inner = favicon.replace(/^[\s\S]*?<svg[^>]*>/, '').replace(/<\/svg>\s*$/, '')
/** The mark only (rings and diamond), without the rounded tile. */
const mark = inner.replace(/<rect[^>]*\/>/, '')

/** The favicon drawn on a full square, with `pad` units (of 48) of margin around the 48×48 artwork. */
function fullBleed(pad) {
  const size = 48 + pad * 2
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${-pad} ${-pad} ${size} ${size}">` +
    `<rect x="${-pad}" y="${-pad}" width="${size}" height="${size}" fill="${BACKGROUND}"/>${mark}</svg>`
}

const ICONS = [
  { file: 'public/icons/icon-192.png', size: 192, svg: favicon, transparent: true },
  { file: 'public/icons/icon-512.png', size: 512, svg: favicon, transparent: true },
  // The mark spans about 31 of 48 units; with 6 units of padding it fits the maskable safe circle.
  { file: 'public/icons/icon-maskable-512.png', size: 512, svg: fullBleed(6) },
  { file: 'public/apple-touch-icon.png', size: 180, svg: fullBleed(2) },
]

mkdirSync(resolve(root, 'public/icons'), { recursive: true })
const browser = await chromium.launch()
try {
  for (const { file, size, svg, transparent = false } of ICONS) {
    const page = await browser.newPage({ viewport: { width: size, height: size }, deviceScaleFactor: 1 })
    const sized = svg.replace('<svg ', `<svg width="${size}" height="${size}" `)
    await page.setContent(`<!doctype html><html><body style="margin:0;background:transparent">${sized}</body></html>`)
    await page.screenshot({ path: resolve(root, file), omitBackground: transparent, clip: { x: 0, y: 0, width: size, height: size } })
    await page.close()
    console.log(`✓ ${file} (${size}×${size})`)
  }
} finally {
  await browser.close()
}

#!/usr/bin/env node
/**
 * Builds public/og-image.jpg — the 1200×630 social preview (WhatsApp, Facebook, X…).
 *
 * Composes the site's public artwork (the licensed illustration at
 * src/assets/brand/wedding-illustration.* when present, otherwise the site's own original
 * illustration src/assets/brand/wedding-couple.svg) with the product name and tagline, and screenshots it with
 * Playwright's Chromium. No personal photos are involved.
 *
 *   node scripts/build-og-image.mjs            → public/og-image.jpg
 *   node scripts/build-og-image.mjs out.png    → custom output (png or jpg)
 */
import { existsSync, readFileSync, statSync } from 'node:fs'
import { extname, resolve } from 'node:path'
import { chromium } from '@playwright/test'

const root = resolve(import.meta.dirname, '..')
const out = resolve(root, process.argv[2] ?? 'public/og-image.jpg')
const MIME = { '.svg': 'image/svg+xml', '.webp': 'image/webp', '.png': 'image/png', '.avif': 'image/avif' }

const licensed = ['webp', 'png', 'avif', 'svg']
  .map((ext) => resolve(root, `src/assets/brand/wedding-illustration.${ext}`))
  .find((file) => existsSync(file))
const artFile = licensed ?? resolve(root, 'src/assets/brand/wedding-couple.svg')
const art = `data:${MIME[extname(artFile)]};base64,${readFileSync(artFile).toString('base64')}`
const favicon = readFileSync(resolve(root, 'public/favicon.svg'), 'utf8')

const html = `<!doctype html>
<html lang="he" dir="rtl"><head><meta charset="utf-8">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Frank+Ruhl+Libre:wght@500;700&family=Heebo:wght@400;500;600&display=block">
<style>
  * { box-sizing: border-box; margin: 0; }
  body { width: 1200px; height: 630px; overflow: hidden; font-family: Heebo, 'Segoe UI', Arial, sans-serif; color: #2F2624;
    background:
      radial-gradient(520px 420px at 0% 0%, #FBE4DF 0%, transparent 65%),
      radial-gradient(520px 420px at 100% 100%, #EAF0E6 0%, transparent 65%),
      radial-gradient(600px 400px at 100% 0%, #F8EBD6 0%, transparent 60%),
      #FFFBF5; }
  .wrap { display: grid; grid-template-columns: 1fr 520px; align-items: center; height: 100%; padding: 0 72px 0 40px; gap: 24px; }
  .copy { padding-inline-start: 8px; }
  .brand { display: flex; align-items: center; gap: 14px; font-size: 26px; font-weight: 600; color: #A6505D; }
  .brand svg { width: 52px; height: 52px; }
  h1 { margin-top: 30px; font-family: 'Frank Ruhl Libre', 'David', serif; font-weight: 500; font-size: 76px; line-height: 1.08; letter-spacing: -.01em; }
  h1 span { color: #A6505D; }
  p { margin-top: 26px; font-size: 29px; line-height: 1.5; color: #5B4A45; max-width: 21em; }
  .pill { display: inline-block; margin-top: 30px; padding: 12px 26px; border-radius: 999px; font-size: 24px; font-weight: 600;
    background: linear-gradient(135deg, #EBD3A3, #D2AF72 50%, #BF9A5E); color: #2E2420; }
  .art { position: relative; height: 540px; border-radius: 260px 260px 36px 36px; overflow: hidden;
    border: 10px solid #FFFDFA; outline: 2px solid #E3CC9E; outline-offset: 8px;
    background: linear-gradient(160deg, #F9E2DE, #F6EAD6); box-shadow: 0 30px 60px -30px rgb(150 85 60 / .55); }
  .art img { width: 100%; height: 100%; object-fit: cover; object-position: 50% 62%; display: block; }
</style></head>
<body><div class="wrap">
  <div class="copy">
    <div class="brand">${favicon}מתחתנים בראש שקט</div>
    <h1>החתונה שלכם,<br><span>הכל במקום אחד</span></h1>
    <p>מנהלים את התקציב, התשלומים, המשימות והמתנות הצפויות — ומתכננים את היום הגדול בראש שקט.</p>
    <div class="pill">בחינם · עם חשבון או בלי</div>
  </div>
  <div class="art"><img src="${art}" alt=""></div>
</div></body></html>`

const browser = await chromium.launch()
try {
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 })
  await page.setContent(html, { waitUntil: 'networkidle' }).catch(() => {})
  await page.evaluate(() => document.fonts.ready)
  const jpg = /\.jpe?g$/i.test(out)
  await page.screenshot({ path: out, type: jpg ? 'jpeg' : 'png', quality: jpg ? 86 : undefined })
  console.log(`${out} — ${(statSync(out).size / 1024).toFixed(0)} KB, art: ${licensed ? 'licensed illustration' : 'original bride-and-groom illustration'}`)
} finally {
  await browser.close()
}

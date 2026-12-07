#!/usr/bin/env node
/**
 * Generates src/assets/brand/wedding-couple.svg — the site's public wedding illustration.
 *
 * Provenance: an original composition written for this project (2026-12-07) from SVG
 * primitives (paths, ellipses, gradients) in the site palette. It is not traced from or based on
 * any existing artwork; the figures are stylized and faceless and depict no real person. No text,
 * logos, fonts, scripts or external references.
 *
 *   node scripts/brand/generate-wedding-couple.mjs   → src/assets/brand/wedding-couple.svg
 */
import { writeFileSync } from 'node:fs'
import { resolve } from 'node:path'

const W = 800, H = 600, cx = 400, cy = 300, r = 232, FLOOR = 556
const f = (n) => Math.round(n * 10) / 10

// ---------- arch garland ----------
let leaves = ''
const sage = ['#A9BFA6', '#C9D8C5', '#8FA98E']
let i = 0
for (let a = 186; a <= 354; a += 6.5) {
  const rad = (a * Math.PI) / 180
  const x = cx + r * Math.cos(rad), y = cy + r * Math.sin(rad)
  for (const side of [-1, 1]) {
    const lx = x + side * 7 * Math.cos(rad + Math.PI / 2), ly = y + side * 7 * Math.sin(rad + Math.PI / 2)
    leaves += `<ellipse cx="${f(lx)}" cy="${f(ly)}" rx="14" ry="5.6" fill="${sage[i++ % 3]}" transform="rotate(${f(a + 90 + side * 40)} ${f(lx)} ${f(ly)})"/>`
  }
}
// trailing vines down the posts
for (const sx of [cx - r, cx + r]) {
  for (let y = cy + 10; y < cy + 150; y += 16) {
    const s = (y / 16) % 2 ? 1 : -1
    leaves += `<ellipse cx="${sx + s * 7}" cy="${y}" rx="11" ry="4.6" fill="${sage[i++ % 3]}" transform="rotate(${s * 35 + 90} ${sx + s * 7} ${y})"/>`
  }
}
const blossom = (x, y, s, rot = 0, a = '#EDB8B0', b = '#F9E2DE') => {
  let p = ''
  for (let k = 0; k < 5; k++) p += `<ellipse cx="0" cy="-10.5" rx="6.6" ry="9.8" fill="${k % 2 ? b : a}" transform="rotate(${k * 72})"/>`
  return `<g transform="translate(${f(x)} ${f(y)}) rotate(${rot}) scale(${s})">${p}<circle r="3.8" fill="#C4A065"/></g>`
}
const rose = (x, y, s, c1 = '#E7A9A2', c2 = '#F6D3CD') => {
  let p = ''
  for (let k = 0; k < 7; k++) p += `<ellipse cx="0" cy="-6.5" rx="6.8" ry="7.6" fill="${c2}" transform="rotate(${k * 51.4})"/>`
  for (let k = 0; k < 5; k++) p += `<ellipse cx="0" cy="-3.6" rx="4.6" ry="5.2" fill="${c1}" transform="rotate(${k * 72 + 30})"/>`
  return `<g transform="translate(${f(x)} ${f(y)}) scale(${s})">${p}<circle r="3" fill="${c1}"/><path d="M-2 0 A2.4 2.4 0 1 1 1.6 1.6" fill="none" stroke="#B8676F" stroke-width="1" opacity=".7"/></g>`
}
const top = cy - r
const flowers = [
  rose(cx, top, 1.5), blossom(cx - 34, top + 3, 1.0, 20), blossom(cx + 34, top + 3, 1.0, -15, '#F2C9C2'),
  rose(cx - 72, top + 12, 1.0, '#D98F93', '#F3C4C2'), rose(cx + 72, top + 12, 1.0), blossom(cx - 112, top + 30, 0.85, 40),
  blossom(cx + 112, top + 30, 0.85, 10), rose(cx - 150, top + 58, 0.8), rose(cx + 150, top + 58, 0.8, '#D98F93', '#F3C4C2'),
  blossom(cx - 190, top + 104, 0.75, 12, '#F2C9C2'), blossom(cx + 190, top + 104, 0.75, -12),
  rose(cx - r + 1, cy - 6, 1.2), blossom(cx - r - 10, cy + 20, 0.9, 30), rose(cx + r - 1, cy - 6, 1.2, '#D98F93', '#F3C4C2'), blossom(cx + r + 10, cy + 20, 0.9, 10),
  blossom(cx - r + 6, cy + 160, 0.6, 5), blossom(cx + r - 6, cy + 160, 0.6, 50),
].join('')

const sprig = (x, y, s, rot, flip = 1) => `<g transform="translate(${x} ${y}) rotate(${rot}) scale(${flip * s} ${s})">
<path d="M0 0 C 26 -24, 54 -56, 104 -106" fill="none" stroke="#7D987F" stroke-width="1.8" stroke-linecap="round"/>
<ellipse fill="#B5C7B2" cx="22" cy="-15" rx="12" ry="5" transform="rotate(18 22 -15)"/><ellipse fill="#CFDCCB" cx="25" cy="-34" rx="12" ry="5" transform="rotate(72 25 -34)"/>
<ellipse fill="#B5C7B2" cx="48" cy="-40" rx="13" ry="5.4" transform="rotate(14 48 -40)"/><ellipse fill="#CFDCCB" cx="50" cy="-62" rx="13" ry="5.4" transform="rotate(76 50 -62)"/>
<ellipse fill="#B5C7B2" cx="74" cy="-69" rx="12" ry="5" transform="rotate(12 74 -69)"/><ellipse fill="#CFDCCB" cx="76" cy="-89" rx="12" ry="5" transform="rotate(78 76 -89)"/></g>`
const heart = (x, y, s, c, o) => `<path transform="translate(${x} ${y}) scale(${s})" fill="${c}" opacity="${o}" d="M0 9s-7.5-4.6-7.5-10.4A4.3 4.3 0 0 1 0-4.1a4.3 4.3 0 0 1 7.5 2.7C7.5 4.4 0 9 0 9z"/>`
const spark = (x, y, s, o) => `<path transform="translate(${x} ${y}) scale(${s})" fill="#C4A065" opacity="${o}" d="M0-10C1 -3 3 -1 10 0 3 1 1 3 0 10-1 3-3 1-10 0-3-1-1-3 0-10z"/>`
const petal = (x, y, rot, c) => `<ellipse cx="${x}" cy="${y}" rx="5" ry="2.6" fill="${c}" transform="rotate(${rot} ${x} ${y})"/>`

// ---------- the couple ----------
const SKIN = '#EBC4A6', SKIN_SH = '#D9A98A', SUIT = '#4A3A44', SUIT_SH = '#3A2D36', HAIR_G = '#3B2B26', HAIR_B = '#7A4A36'

const groom = `
<g id="groom">
  <!-- legs & shoes -->
  <path d="M322 428 L317 548 Q318 553 324 553 L337 553 L344 468 L351 553 L364 553 Q370 553 370 548 L366 428 Z" fill="${SUIT_SH}"/>
  <ellipse cx="329" cy="554" rx="14" ry="5" fill="#2A2026"/><ellipse cx="359" cy="554" rx="14" ry="5" fill="#2A2026"/>
  <!-- back arm -->
  <path d="M312 294 Q298 300 296 330 L294 414 Q300 420 308 414 L312 340 Z" fill="${SUIT_SH}"/>
  <path d="M294 410 L308 410 L308 416 L294 416 Z" fill="#FFFDFA"/>
  <ellipse cx="301" cy="423" rx="6.5" ry="8" fill="${SKIN_SH}"/>
  <!-- jacket -->
  <path d="M312 293 Q318 284 332 282 L358 282 Q372 284 378 293 L384 352 L378 440 Q345 450 310 440 L304 352 Z" fill="${SUIT}"/>
  <path d="M345 330 L345 440" stroke="${SUIT_SH}" stroke-width="1.6"/>
  <!-- shirt, lapels, bow tie -->
  <path d="M333 283 L345 336 L357 283 Z" fill="#FFFDFA"/>
  <path d="M333 283 L345 336 L336 300 L326 290 Z" fill="${SUIT_SH}" opacity=".85"/>
  <path d="M357 283 L345 336 L354 300 L364 290 Z" fill="${SUIT_SH}" opacity=".85"/>
  <path d="M337 287 L345 291 L353 287 L353 296 L345 292 L337 296 Z" fill="#2A2026"/>
  <circle cx="345" cy="352" r="2" fill="#C4A065"/><circle cx="345" cy="372" r="2" fill="#C4A065"/>
  <!-- boutonniere -->
  ${blossom(366, 306, 0.42, 10)}
  <ellipse cx="372" cy="314" rx="6" ry="2.4" fill="#8FA98E" transform="rotate(50 372 314)"/>
  <!-- front arm reaching to the bride -->
  <path d="M378 293 Q390 298 392 324 L402 396 Q396 402 388 398 L378 340 Z" fill="${SUIT}"/>
  <path d="M380 312 L388 392" stroke="${SUIT_SH}" stroke-width="1.4" opacity=".7"/>
  <path d="M388 394 L402 392 L403 399 L389 401 Z" fill="#FFFDFA"/>
  <!-- neck & head (faceless, gently tilted toward the bride) -->
  <g transform="rotate(7 345 276)">
    <rect x="338" y="262" width="14" height="22" rx="5" fill="${SKIN_SH}"/>
    <ellipse cx="345" cy="244" rx="21" ry="24" fill="${SKIN}"/>
    <path d="M323 246 Q320 218 344 214 Q368 212 368 236 Q364 226 350 226 Q336 226 330 238 Q327 244 323 246 Z" fill="${HAIR_G}"/>
    <ellipse cx="357" cy="254" rx="4.5" ry="2.6" fill="#E9A99D" opacity=".55"/>
  </g>
</g>`

const bride = `
<g id="bride">
  <!-- veil, behind everything -->
  <path d="M470 236 Q520 270 532 360 Q544 460 586 540 Q540 552 500 546 Q506 440 488 360 Q478 300 462 252 Z" fill="#FFFFFF" opacity=".55"/>
  <path d="M470 236 Q520 270 532 360 Q544 460 586 540" fill="none" stroke="#F1E3DA" stroke-width="1.5" opacity=".9"/>
  <!-- skirt -->
  <path d="M438 372 Q424 430 398 500 Q384 536 372 556 Q462 566 552 556 Q534 520 516 486 Q490 430 476 372 Z" fill="url(#gown)"/>
  <path d="M446 384 Q432 470 410 552 M458 384 Q456 470 452 556 M468 384 Q482 470 506 554" fill="none" stroke="#EADBD0" stroke-width="1.6" opacity=".9"/>
  <path d="M372 556 Q392 548 412 556 Q432 548 452 557 Q472 548 492 556 Q512 548 532 556 Q542 552 552 556" fill="none" stroke="#E6D3C6" stroke-width="2"/>
  <!-- bodice with sweetheart neckline -->
  <path d="M438 300 Q446 294 456 302 Q466 294 474 300 L478 378 Q457 386 436 378 Z" fill="#FFFDFA"/>
  <path d="M436 376 Q457 384 478 376" fill="none" stroke="#C4A065" stroke-width="3" stroke-linecap="round"/>
  <!-- shoulders & neck -->
  <path d="M432 302 Q434 288 448 284 L464 284 Q478 288 480 302 Q474 296 466 300 Q458 290 456 300 Q454 290 446 300 Q438 296 432 302 Z" fill="${SKIN}"/>
  <rect x="450" y="266" width="12" height="22" rx="5" fill="${SKIN_SH}"/>
  <!-- arm holding the groom's hand -->
  <path d="M436 306 Q420 356 404 404" fill="none" stroke="${SKIN}" stroke-width="9" stroke-linecap="round"/>
  <!-- joined hands -->
  <circle cx="400" cy="408" r="8" fill="${SKIN}"/><circle cx="396" cy="403" r="6.5" fill="${SKIN_SH}"/>
  <!-- other arm holding the bouquet -->
  <path d="M478 306 Q492 346 474 386" fill="none" stroke="${SKIN}" stroke-width="9" stroke-linecap="round"/>
  <!-- bouquet -->
  <g transform="translate(470 392) scale(1.35) translate(-470 -392)">
    <path d="M466 398 Q462 418 458 430 M472 398 Q474 420 478 432" stroke="#EAD3C0" stroke-width="2.6" fill="none" stroke-linecap="round"/>
    <ellipse cx="452" cy="394" rx="10" ry="3.8" fill="#8FA98E" transform="rotate(-30 452 394)"/>
    <ellipse cx="489" cy="392" rx="10" ry="3.8" fill="#A9BFA6" transform="rotate(28 489 392)"/>
    <ellipse cx="470" cy="404" rx="9" ry="3.6" fill="#8FA98E" transform="rotate(84 470 404)"/>
    ${rose(460, 386, 0.72)}${rose(480, 386, 0.7, '#D98F93', '#F3C4C2')}${rose(470, 377, 0.66, '#F2C9C2', '#FFFFFF')}${blossom(470, 394, 0.42, 10, '#F9E2DE', '#FFFFFF')}
  </g>
  <!-- head (faceless, tilted toward the groom) -->
  <g transform="rotate(-9 456 272)">
    <path d="M436 246 Q432 274 440 286 L448 276 Z" fill="${HAIR_B}"/>
    <ellipse cx="456" cy="250" rx="19.5" ry="23" fill="${SKIN}"/>
    <path d="M436 252 Q432 222 456 220 Q480 220 478 248 Q472 232 458 232 Q446 234 442 244 Q440 250 436 252 Z" fill="${HAIR_B}"/>
    <circle cx="477" cy="236" r="10" fill="${HAIR_B}"/>
    ${blossom(472, 226, 0.4, 0, '#F9E2DE', '#FFFFFF')}
    <ellipse cx="446" cy="260" rx="4.5" ry="2.6" fill="#E9A99D" opacity=".55"/>
  </g>
</g>`

const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">
<title>Original illustration: a bride and groom under a floral chuppah</title>
<defs>
<radialGradient id="glow" cx="50%" cy="56%" r="56%"><stop offset="0" stop-color="#FFFDFA"/><stop offset=".55" stop-color="#FBEDE7" stop-opacity=".75"/><stop offset="1" stop-color="#FBEDE7" stop-opacity="0"/></radialGradient>
<radialGradient id="sun" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="#FFF6EC"/><stop offset=".7" stop-color="#FBE3DA" stop-opacity=".9"/><stop offset="1" stop-color="#F7D8D0" stop-opacity="0"/></radialGradient>
<linearGradient id="gold" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#EBD3A3"/><stop offset=".5" stop-color="#C4A065"/><stop offset="1" stop-color="#A9844A"/></linearGradient>
<linearGradient id="gown" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFFFFF"/><stop offset=".7" stop-color="#FBF5EF"/><stop offset="1" stop-color="#F1E5DA"/></linearGradient>
<linearGradient id="drape" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFFFFF" stop-opacity=".9"/><stop offset="1" stop-color="#FAF2E7" stop-opacity="0"/></linearGradient>
</defs>
<ellipse cx="${cx}" cy="${cy + 40}" rx="340" ry="260" fill="url(#glow)"/>
<circle cx="${cx}" cy="${cy + 6}" r="150" fill="url(#sun)"/>
<!-- soft hills -->
<path d="M40 ${FLOOR} Q120 ${FLOOR - 50} 260 ${FLOOR - 76} Q330 ${FLOOR - 86} 400 ${FLOOR - 60} Q520 ${FLOOR - 104} 640 ${FLOOR - 62} Q700 ${FLOOR - 40} 760 ${FLOOR} Z" fill="#E3EBDF" opacity=".75"/>
<path d="M80 ${FLOOR} Q200 ${FLOOR - 40} 320 ${FLOOR - 34} Q440 ${FLOOR - 30} 540 ${FLOOR - 48} Q640 ${FLOOR - 40} 720 ${FLOOR} Z" fill="#D5E1D1" opacity=".7"/>
<!-- chuppah: canopy drape and gold frame -->
<path d="M${cx - r + 8} ${cy - 30} C ${cx - 130} ${cy + 18}, ${cx - 60} ${cy - 24}, ${cx} ${cy - 12} C ${cx + 60} ${cy - 24}, ${cx + 130} ${cy + 18}, ${cx + r - 8} ${cy - 30} L ${cx + r - 8} ${cy - 110} A ${r - 8} ${r - 8} 0 0 0 ${cx - r + 8} ${cy - 110} Z" fill="url(#drape)" opacity=".75"/>
<path d="M${cx - r} ${FLOOR} V${cy} A${r} ${r} 0 0 1 ${cx + r} ${cy} V${FLOOR}" fill="none" stroke="url(#gold)" stroke-width="5" stroke-linecap="round"/>
<path d="M${cx - r + 20} ${FLOOR} V${cy} A${r - 20} ${r - 20} 0 0 1 ${cx + r - 20} ${cy} V${FLOOR}" fill="none" stroke="#EBD3A3" stroke-width="1.4" opacity=".8"/>
${leaves}${flowers}
${sprig(cx - r - 12, FLOOR, 1.1, 0)}${sprig(cx + r + 12, FLOOR, 1.1, 0, -1)}
<!-- floor -->
<ellipse cx="${cx}" cy="${FLOOR + 2}" rx="300" ry="9" fill="#E8D9C4" opacity=".6"/>
<ellipse cx="${cx + 20}" cy="${FLOOR}" rx="140" ry="8" fill="#C9B29A" opacity=".35"/>
${heart(cx - 60, 150, 1.3, '#EDB8B0', .9)}${heart(cx + 46, 128, 1.0, '#C46B76', .55)}${heart(cx - 168, 300, 1.0, '#EDB8B0', .8)}${heart(cx + 170, 270, 0.9, '#C46B76', .5)}
${spark(cx - 120, 196, 1.0, .8)}${spark(cx + 118, 186, 0.8, .7)}${spark(cx + 16, 170, 0.6, .6)}${spark(cx - 176, 380, 0.7, .55)}${spark(cx + 182, 372, 0.8, .55)}
${groom}${bride}
${petal(300, 548, 20, '#EDB8B0')}${petal(560, 546, -30, '#F2C9C2')}${petal(250, 552, 60, '#F2C9C2')}${petal(610, 552, 10, '#EDB8B0')}${petal(520, 560, 70, '#EDB8B0')}
</svg>
`
const out = resolve(import.meta.dirname, '../../src/assets/brand/wedding-couple.svg')
writeFileSync(out, `${svg.replace(/\n\s*/g, '').replace(/<!--.*?-->/g, '')}\n`)
console.log(out)

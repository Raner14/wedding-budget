import { useState } from 'react'
import { Rings } from './Botanicals.jsx'
import brandArtUrl from '../assets/brand/brand-arch.svg?url'
import './BrandIllustration.css'

/*
 * The public, people-free artwork of the site (landing page, guest calculator hero, guest task
 * header). A licensed wedding illustration placed at src/assets/brand/wedding-illustration.*
 * (webp, avif, png or a sanitized svg — see README "Brand illustration") is picked up
 * automatically at build time; otherwise the site's own arch-and-rings composition is used.
 * Both are bundled by Vite (hashed, immutable-cached), never hotlinked.
 */
const licensed = Object.values(
  import.meta.glob('../assets/brand/wedding-illustration.{webp,avif,png,svg}', { eager: true, query: '?url', import: 'default' }),
)[0]

const BRAND_ART = licensed
  ? { src: licensed, kind: 'licensed' }
  : { src: brandArtUrl, kind: 'brand' }

/**
 * @param {{ className?: string, priority?: boolean, src?: string }} props
 *   `src` overrides the artwork (tests use it to simulate a missing file).
 */
export default function BrandIllustration({ className = '', priority = false, src = BRAND_ART.src }) {
  const [failedSrc, setFailedSrc] = useState(null)
  const failed = failedSrc === src

  return (
    <div className={`brand-art ${className}`.trim()} data-testid="brand-illustration" data-art={failed ? 'fallback' : BRAND_ART.kind}>
      {failed ? (
        <div className="brand-art-fallback" aria-hidden="true"><Rings className="brand-art-fallback-icon" /></div>
      ) : (
        <img
          src={src}
          width="800"
          height="600"
          alt=""
          decoding="async"
          fetchPriority={priority ? 'high' : undefined}
          loading={priority ? undefined : 'lazy'}
          onError={() => setFailedSrc(src)}
        />
      )}
    </div>
  )
}

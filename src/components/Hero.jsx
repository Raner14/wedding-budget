import { useState } from 'react'
import Icon from './Icon.jsx'
import Reveal from './Reveal.jsx'
import { Blossom, Heart, Rings, Sprig } from './Botanicals.jsx'
import { Link } from 'react-router'
import { useAccount } from '../account/accountContext.js'
import { coupleNames } from '../account/coupleName.js'
import './Hero.css'

const HERO_WIDTHS = [640, 960, 1280, 1672]
const srcSet = (ext) => HERO_WIDTHS.map((w) => `/images/couple-${w}.${ext} ${w}w`).join(', ')
/*
 * The frame crops with object-fit: cover by HEIGHT, so the rendered image width is
 * frame height × 16:9 → mobile 300px → ~533px, tablet 400px → ~711px, desktop 580px → ~1030px.
 */
const PHOTO_SIZES = '(min-width: 1024px) 1030px, (min-width: 640px) 711px, 533px'

export default function Hero() {
  const account = useAccount()
  if (account.status === 'signed-in') return <CoupleHero account={account} />
  return <GuestHero />
}

/** The original landing hero (guests, and whenever accounts are off). */
function GuestHero() {
  const [photoFailed, setPhotoFailed] = useState(false)

  return (
    <section className="hero" aria-labelledby="page-title">
      <div className="hero-grid">
        <Reveal className="hero-copy">
          <p className="hero-eyebrow"><Heart />מחשבון תקציב חתונה</p>
          <h1 className="hero-title" id="page-title" tabIndex={-1}>
            מתחתנים{' '}
            <span className="hl">
              בראש שקט
              <svg className="swash" viewBox="0 0 200 16" preserveAspectRatio="none" aria-hidden="true" focusable="false">
                <path d="M3 11 C 45 3, 105 2, 197 9" />
              </svg>
            </span>
          </h1>
          <p className="hero-sub">מתכננים את חתונת החלומות, בלי הפתעות בתקציב.</p>
          <div className="hero-cta">
            <a className="btn btn-gold btn-lg" href="#calculator">
              בואו נחשב את החתונה שלנו
              <Icon name="arrowDown" strokeWidth={2} />
            </a>
          </div>
          <ul className="hero-perks" aria-label="יתרונות">
            <li><Icon name="check" strokeWidth={2.2} />בלי הרשמה</li>
            <li><Icon name="lock" strokeWidth={2} />הנתונים נשארים אצלכם</li>
            <li><Icon name="clock" strokeWidth={2} />שלוש דקות</li>
          </ul>
        </Reveal>

        <Reveal as="figure" className="hero-photo">
          <div className="photo-frame">
            {photoFailed ? (
              <div className="photo-fallback" aria-hidden="true"><Rings className="photo-fallback-icon" />התמונה שלנו</div>
            ) : (
              <picture>
                <source type="image/webp" srcSet={srcSet('webp')} sizes={PHOTO_SIZES} />
                <img
                  src="/images/couple-1280.jpg"
                  srcSet={srcSet('jpg')}
                  sizes={PHOTO_SIZES}
                  width="1672"
                  height="941"
                  alt="אנחנו, הזוג שמאחורי האתר, מחובקים ומחייכים מול שקיעה על חוף הים"
                  fetchPriority="high"
                  decoding="async"
                  onError={() => setPhotoFailed(true)}
                />
              </picture>
            )}
          </div>
          <Sprig className="sprig sprig-a" />
          <Sprig className="sprig sprig-b" />
          <Blossom className="blossom-a" />
          <figcaption className="love-note"><Heart />נבנה באהבה, לקראת החתונה שלנו</figcaption>
        </Reveal>
      </div>
    </section>
  )
}

/** The same hero, personalized for a signed-in couple: their names and their own photo. */
function CoupleHero({ account }) {
  const names = coupleNames(account.wedding)
  const [failedUrl, setFailedUrl] = useState(null)
  const photoUrl = account.photoUrl && account.photoUrl !== failedUrl ? account.photoUrl : null

  return (
    <section className="hero" aria-labelledby="page-title">
      <div className="hero-grid">
        <Reveal className="hero-copy">
          <p className="hero-eyebrow"><Heart />מחשבון תקציב החתונה שלנו</p>
          <h1 className="hero-title" id="page-title" tabIndex={-1}>
            {names ? 'החתונה של' : 'החתונה'}{' '}
            <span className="hl">
              {names || 'שלנו'}
              <svg className="swash" viewBox="0 0 200 16" preserveAspectRatio="none" aria-hidden="true" focusable="false">
                <path d="M3 11 C 45 3, 105 2, 197 9" />
              </svg>
            </span>
          </h1>
          <p className="hero-sub">מתכננים את חתונת החלומות, בלי הפתעות בתקציב.</p>
          <div className="hero-cta">
            <a className="btn btn-gold btn-lg" href="#calculator">
              בואו נחשב את החתונה שלנו
              <Icon name="arrowDown" strokeWidth={2} />
            </a>
          </div>
          <ul className="hero-perks" aria-label="החשבון שלכם">
            <li><Icon name="cloud" strokeWidth={2} />נשמר בחשבון שלכם</li>
            <li><Icon name="check" strokeWidth={2.2} />זמין מכל מכשיר</li>
            <li><Icon name="lock" strokeWidth={2} />רק אתם רואים</li>
          </ul>
        </Reveal>

        <Reveal as="figure" className="hero-photo">
          <div className="photo-frame">
            {photoUrl ? (
              <img
                className="couple-photo"
                src={photoUrl}
                alt={names ? `התמונה של ${names}` : 'התמונה שלנו'}
                decoding="async"
                onError={() => setFailedUrl(photoUrl)}
              />
            ) : (
              <div className="photo-fallback">
                <Rings className="photo-fallback-icon" />
                <Link to="/account" className="photo-add-link">הוסיפו את התמונה שלכם</Link>
              </div>
            )}
          </div>
          <Sprig className="sprig sprig-a" />
          <Sprig className="sprig sprig-b" />
          <Blossom className="blossom-a" />
        </Reveal>
      </div>
    </section>
  )
}

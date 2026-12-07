import { useState } from 'react'
import Reveal from '../Reveal.jsx'
import { Heart, Sprig } from '../Botanicals.jsx'
import { useAccount } from '../../account/accountContext.js'
import BrandIllustration from '../BrandIllustration.jsx'

/** Compact page header for the task planner, echoing the calculator hero (arch artwork or the couple's own photo, serif title). */
export default function TasksHeader() {
  const account = useAccount()
  const isCouple = account.status === 'signed-in'
  const [photoFailed, setPhotoFailed] = useState(false)
  return (
    <Reveal as="section" className="tasks-hero" aria-labelledby="page-title">
      <div className="tasks-hero-copy">
        <p className="tasks-eyebrow"><Heart />רשימת המשימות</p>
        <h1 id="page-title" tabIndex={-1}>המשימות <span>שלנו</span></h1>
        <p className="tasks-hero-sub">צעד אחר צעד, עד החופה. מוסיפים, מסמנים ונהנים מהדרך.</p>
      </div>
      <div className="mini-arch" aria-hidden="true">
        <div>
          {isCouple && account.photoUrl && !photoFailed && (
            <img className="couple-photo" src={account.photoUrl} alt="" decoding="async" onError={() => setPhotoFailed(true)} />
          )}
          {!isCouple && <BrandIllustration />}
        </div>
      </div>
      <Sprig className="sprig tasks-hero-sprig" />
    </Reveal>
  )
}

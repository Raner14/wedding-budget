import { useState, useSyncExternalStore } from 'react'
import Modal from './Modal.jsx'
import Icon from './Icon.jsx'
import { canPromptInstall, promptInstall, subscribeInstallPrompt } from '../lib/installPrompt.js'
import './InstallDialog.css'

/**
 * Optional help for adding the site to the home screen. Opened only by the user, from the footer.
 * It explains the steps per platform and how to keep guest data; it never moves, copies or
 * clears data itself. No offline support is offered or implied.
 */
export default function InstallDialog({ onClose }) {
  const canPrompt = useSyncExternalStore(subscribeInstallPrompt, canPromptInstall, () => false)
  const [outcome, setOutcome] = useState(null)

  async function handleInstall() {
    setOutcome(await promptInstall())
  }

  return (
    <Modal
      title="הוספה למסך הבית"
      onClose={onClose}
      description="אפשר להוסיף את האתר למסך הבית ולפתוח אותו כמו אפליקציה, עם אייקון משלו. זה לא חובה, והאתר ממשיך לעבוד בדפדפן כרגיל. צריך חיבור לאינטרנט, כמו באתר."
    >
      <section className="modal-section install-section install-data" aria-labelledby="install-data-title">
        <h3 id="install-data-title">לפני שמתקינים: הנתונים שלכם</h3>
        <p>
          <strong>באייפון</strong>, האפליקציה במסך הבית שומרת נתונים בנפרד מ־Safari. מה שהזנתם בלי חשבון לא יופיע בה מעצמו.
          כדי להעביר אותו:
        </p>
        <ol>
          <li>כאן בדפדפן: „גיבוי ושחזור” בתחתית המחשבון ← „הורדת קובץ גיבוי”.</li>
          <li>פותחים את האפליקציה ממסך הבית ← „שימוש ללא חשבון” ← „גיבוי ושחזור” ← „בחירת קובץ גיבוי”, ומאשרים את השחזור.</li>
        </ol>
        <p>הנתונים בדפדפן לא נמחקים. מכאן והלאה יש שני עותקים נפרדים, ושינוי באחד לא יופיע בשני.</p>
        <p>
          <strong>עם חשבון</strong>, פשוט נכנסים באפליקציה עם המייל והסיסמה, והנתונים מגיעים מהחשבון.
          באנדרואיד הנתונים בדרך כלל משותפים עם Chrome, אבל כדאי לשמור קובץ גיבוי לפני ההתקנה בכל מקרה.
        </p>
      </section>

      <section className="modal-section install-section" aria-labelledby="install-android-title">
        <h3 id="install-android-title">באנדרואיד (Chrome)</h3>
        {canPrompt && (
          <div className="modal-actions install-prompt">
            <button type="button" className="btn btn-gold" onClick={handleInstall}>
              <Icon name="download" strokeWidth={2} />
              התקנה
            </button>
          </div>
        )}
        {outcome === 'accepted' && <p role="status">האפליקציה נוספה. אפשר לפתוח אותה מהמסך הבית.</p>}
        <p>
          {canPrompt ? 'או ידנית: ' : ''}תפריט <span aria-label="שלוש נקודות">⋮</span> בפינת הדפדפן ← „הוספה למסך הבית” או „התקנת אפליקציה”.
        </p>
      </section>

      <section className="modal-section install-section" aria-labelledby="install-ios-title">
        <h3 id="install-ios-title">באייפון (Safari)</h3>
        <p>
          כפתור השיתוף <Icon name="upload" strokeWidth={2} className="install-inline-icon" /> ← „הוספה למסך הבית” ← „הוספה”.
          אם האפשרות לא מופיעה, גוללים למטה ברשימת השיתוף. השמות והמיקום יכולים להשתנות מעט בין גרסאות iOS.
        </p>
        <p>
          קישורים במיילים (אימות חשבון, איפוס סיסמה) נפתחים ב־Safari ולא באפליקציה.
          אחרי שאישרתם את המייל, חזרו לאפליקציה והיכנסו. כדי לאפס סיסמה, בקשו את הקישור מ־Safari, ואחר כך היכנסו באפליקציה עם הסיסמה החדשה.
        </p>
      </section>

      <div className="modal-actions">
        <button type="button" className="btn btn-ghost" onClick={onClose}>סגירה</button>
      </div>
    </Modal>
  )
}

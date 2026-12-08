import { Link } from 'react-router'
import AuthLayout from '../auth/AuthLayout.jsx'
import { formatLegalDate, LEGAL, PRIVACY_PATH } from '../../legal/legalInfo.js'
import './LegalPages.css'

const Mail = () => <a href={`mailto:${LEGAL.contactEmail}`}><bdi dir="ltr">{LEGAL.contactEmail}</bdi></a>

/** Short, plain-language terms of use for the free planning tool. */
export default function TermsPage() {
  return (
    <AuthLayout wide kicker="תנאי שימוש" title="תנאי השימוש" intro={`בתוקף מ־${formatLegalDate()}`}>
      <div className="legal-doc">
        <section className="auth-section">
          <h2>מה השירות</h2>
          <p>
            „מתחתנים בראש שקט” הוא כלי חינמי לתכנון חתונה: מחשבון תקציב, מעקב תשלומים ומקדמות, הערכת מתנות ורשימת משימות.
            האתר מופעל על ידי {LEGAL.controller}, באופן פרטי. השימוש באתר כפוף לתנאים האלה ול<Link to={PRIVACY_PATH}>מדיניות הפרטיות</Link>.
          </p>
        </section>

        <section className="auth-section">
          <h2>שירות חינמי בשלב ניסיוני</h2>
          <p>
            השירות ניתן בחינם, והוא עדיין מתפתח. ייתכנו בו שינויים, תקלות או הפסקות. אנחנו משתדלים לשמור עליו זמין ותקין,
            אבל לא מתחייבים לזמינות רציפה או לתוצאה מסוימת.
          </p>
        </section>

        <section className="auth-section">
          <h2>החישובים הם הערכה בלבד</h2>
          <p>
            הסכומים שהאתר מציג, ובהם תחזית המתנות, העלות לאורח והמאזן, הם הערכות שמבוססות על הנתונים שהזנתם. הם לא התחייבות
            ולא ייעוץ פיננסי. לפני החלטה או התחייבות מול ספקים, בדקו את הסכומים בעצמכם.
          </p>
        </section>

        <section className="auth-section">
          <h2>האחריות שלכם</h2>
          <ul>
            <li>אתם אחראים לנכונות המידע שאתם מזינים, ולשמירה על הסיסמה שלכם.</li>
            <li>העלו רק תמונות שמותר לכם להשתמש בהן.</li>
            <li>אל תשתמשו באתר למטרה לא חוקית, ואל תנסו לעקוף את מנגנוני האבטחה שלו או לגשת לנתונים של אחרים.</li>
            <li>מומלץ להוריד מדי פעם קובץ גיבוי (כפתור „גיבוי ושחזור”).</li>
          </ul>
        </section>

        <section className="auth-section">
          <h2>הנתונים שלכם</h2>
          <p>
            המידע שאתם מזינים שייך לכם. אפשר להוריד אותו כקובץ בכל עת, ולמחוק את החשבון בדף „החשבון שלנו”.
            איך אנחנו שומרים את המידע ומי מקבל אותו, מפורט ב<Link to={PRIVACY_PATH}>מדיניות הפרטיות</Link>.
          </p>
        </section>

        <section className="auth-section">
          <h2>הגבלת אחריות</h2>
          <p>
            ככל שהדין מאפשר, השירות ניתן „כמו שהוא” (AS IS), ואין לנו אחריות לנזק שנגרם מהסתמכות על החישובים, מתקלה, מהפסקת השירות
            או מאובדן נתונים. אין בתנאים האלה כדי לגרוע מזכות שעומדת לכם לפי דין, ואם אחת מהן אינה ניתנת להגבלה, היא חלה.
          </p>
        </section>

        <section className="auth-section">
          <h2>קניין רוחני</h2>
          <p>
            העיצוב, האיורים, הטקסטים והקוד של האתר שייכים למפעיל האתר. מותר להשתמש באתר לתכנון החתונה שלכם, אבל לא להעתיק אותו
            או להפיץ אותו. רכיבי קוד פתוח וגופנים שבאתר כפופים לרישיונות שלהם.
          </p>
        </section>

        <section className="auth-section">
          <h2>שינויים והפסקת השירות</h2>
          <p>
            אנחנו רשאים לשנות את השירות או את התנאים, או להפסיק את השירות. על שינוי מהותי בתנאים או על סגירת השירות נודיע מראש
            בזמן סביר, באתר, ולמשתמשים עם חשבון גם במייל, כשאפשר. כך תוכלו להוריד את הנתונים לפני כן.
          </p>
        </section>

        <section className="auth-section">
          <h2>יצירת קשר</h2>
          <p>לשאלות, בקשות או תקלות: <Mail />.</p>
        </section>

        <p className="legal-links"><Link to={PRIVACY_PATH}>מדיניות הפרטיות</Link> · <Link to="/welcome">חזרה לאתר</Link></p>
      </div>
    </AuthLayout>
  )
}

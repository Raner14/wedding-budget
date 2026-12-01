/**
 * Supabase Auth errors → short Hebrew messages. Sign-in failures use one message, so the
 * site never reveals whether an e-mail address has an account.
 */
const BY_CODE = {
  invalid_credentials: 'האימייל או הסיסמה לא נכונים.',
  email_not_confirmed: 'צריך לאשר את כתובת האימייל לפני הכניסה. חפשו את המייל ששלחנו (גם בתיקיית הספאם).',
  user_already_exists: 'אם הכתובת חדשה, נשלח אליה מייל אימות.',
  email_exists: 'אם הכתובת חדשה, נשלח אליה מייל אימות.',
  weak_password: 'הסיסמה חלשה מדי: לפחות 8 תווים, עם אותיות וגם ספרות.',
  same_password: 'הסיסמה החדשה זהה לקודמת.',
  over_email_send_rate_limit: 'נשלחו יותר מדי מיילים. נסו שוב בעוד כמה דקות.',
  over_request_rate_limit: 'יותר מדי ניסיונות. נסו שוב בעוד כמה דקות.',
  signup_disabled: 'ההרשמה סגורה כרגע.',
  email_address_invalid: 'כתובת האימייל לא תקינה.',
  validation_failed: 'יש לבדוק את הפרטים שהוזנו.',
  reauthentication_needed: 'מטעמי אבטחה, צריך להיכנס מחדש לפני השינוי.',
  otp_expired: 'הקישור פג תוקף. בקשו קישור חדש.',
  flow_state_expired: 'הקישור פג תוקף. בקשו קישור חדש.',
  session_not_found: 'החיבור פג. היכנסו שוב.',
}

export const NETWORK_MESSAGE = 'אין חיבור לשרת. בדקו את החיבור לאינטרנט ונסו שוב.'
export const GENERIC_MESSAGE = 'משהו השתבש. נסו שוב בעוד רגע.'

export function authErrorMessage(error) {
  if (!error) return GENERIC_MESSAGE
  if (BY_CODE[error.code]) return BY_CODE[error.code]
  const message = String(error.message ?? '')
  if (error.name === 'AuthRetryableFetchError' || error.status === 0 || /fetch|network/i.test(message)) return NETWORK_MESSAGE
  if (/invalid login credentials/i.test(message)) return BY_CODE.invalid_credentials
  if (/email not confirmed/i.test(message)) return BY_CODE.email_not_confirmed
  if (/password/i.test(message) && /(weak|short|least|characters)/i.test(message)) return BY_CODE.weak_password
  if (error.status === 429) return BY_CODE.over_request_rate_limit
  return GENERIC_MESSAGE
}

export const PASSWORD_MIN_LENGTH = 8

/** Client-side check matching the server policy (8+ characters, letters and digits). */
export function validatePassword(password) {
  if (password.length < PASSWORD_MIN_LENGTH) return `לפחות ${PASSWORD_MIN_LENGTH} תווים.`
  if (!/\p{L}/u.test(password) || !/\d/.test(password)) return 'צריך אותיות וגם ספרות.'
  return null
}

export function validateEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) ? null : 'כתובת האימייל לא תקינה.'
}

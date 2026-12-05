/** Hebrew descriptions of merge conflicts for the conflict dialog. */
const EVENT_LABELS = {
  invitedGuests: 'מספר המוזמנים',
  attendanceRate: 'אחוז ההגעה הצפוי',
  mealPrice: 'מחיר למנה',
  minimumMeals: 'מינימום מנות מובטח',
  averageGift: 'מתנה ממוצעת',
  reserveAvailable: 'מקומות רזרבה',
  reserveGuests: 'אורחי רזרבה צפויים',
  reserveMealPrice: 'מחיר מנת רזרבה',
  reserveGift: 'מתנה מאורח רזרבה',
}
const LIST_LABELS = { expenses: 'הוצאה', 'familyGifts.items': 'מתנה מהמשפחה', tasks: 'משימה' }
const FIELD_LABELS = { name: 'שם', label: 'ממי', amount: 'סכום', paid: 'שולם עד כה', title: 'כותרת', done: 'סטטוס' }

function valueText(field, value) {
  if (value === undefined || value === null) return '—'
  if (field === 'done') return value ? 'בוצעה' : 'פתוחה'
  if (field === 'familyGifts.enabled') return value ? 'פעילות' : 'כבויות'
  if (typeof value === 'string') return value.trim() === '' ? '(ריק)' : value
  if (typeof value === 'object') return 'הודעה על מנות רזרבה'
  return String(value)
}

const itemName = (item) => item?.title ?? item?.name ?? item?.label ?? ''

/** @returns {{ title: string, local: string, remote: string }} */
export function describeConflict(conflict) {
  if (conflict.type === 'item') {
    const any = conflict.local ?? conflict.remote ?? conflict.base
    const what = `${LIST_LABELS[conflict.list] ?? 'פריט'} „${itemName(any) || 'ללא שם'}”`
    const side = (item) => (item ? `נשמר ${item.amount ? `(${item.amount})` : item.done !== undefined ? `(${item.done ? 'בוצעה' : 'פתוחה'})` : ''}`.trim() : 'נמחק')
    return { title: what, local: side(conflict.local), remote: side(conflict.remote) }
  }
  if (conflict.list) {
    const name = itemName(conflict.item)
    const title = `${LIST_LABELS[conflict.list] ?? 'פריט'}${name ? ` „${name}”` : ''} · ${FIELD_LABELS[conflict.field] ?? conflict.field}`
    return { title, local: valueText(conflict.field, conflict.local), remote: valueText(conflict.field, conflict.remote) }
  }
  const [, field] = conflict.field.split('.')
  const title = conflict.field === 'familyGifts.enabled' ? 'מתנות מהמשפחה' : conflict.field === 'notices.prepaidReserve' ? 'הודעת מנות רזרבה'
      : conflict.field === 'payments.venuePaid' ? 'שולם לאולם עד כה' : EVENT_LABELS[field] ?? field
  return { title, local: valueText(conflict.field, conflict.local), remote: valueText(conflict.field, conflict.remote) }
}

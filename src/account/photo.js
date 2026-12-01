/**
 * Couple photo preparation, entirely in the browser: decode, resize to at most 1600px on the
 * long edge and re-encode (WebP, or JPEG where WebP encoding is unavailable). Re-encoding drops
 * ALL metadata (EXIF, GPS, camera data). The result is small enough for the 2MB bucket limit.
 */
export const MAX_SOURCE_BYTES = 15 * 1024 * 1024
export const MAX_OUTPUT_BYTES = 2 * 1024 * 1024
export const MAX_EDGE = 1600

export const PHOTO_MESSAGES = {
  type: 'אפשר להעלות רק קובץ תמונה (JPG, PNG, WebP).',
  size: 'התמונה גדולה מדי. אפשר לבחור תמונה עד 15MB.',
  decode: 'לא הצלחנו לפתוח את התמונה בדפדפן הזה. נסו תמונה בפורמט JPG או PNG.',
  encode: 'לא הצלחנו לעבד את התמונה. נסו תמונה אחרת.',
}

export class PhotoError extends Error {
  constructor(code) {
    super(PHOTO_MESSAGES[code] ?? PHOTO_MESSAGES.encode)
    this.code = code
  }
}

const toBlob = (canvas, type, quality) => new Promise((resolve) => canvas.toBlob(resolve, type, quality))

/**
 * @param {File} file
 * @returns {Promise<{ blob: Blob, type: 'image/webp'|'image/jpeg', ext: 'webp'|'jpg', width: number, height: number }>}
 */
export async function preparePhoto(file) {
  if (!file || typeof file.type !== 'string' || !file.type.startsWith('image/') || file.type === 'image/svg+xml') {
    throw new PhotoError('type')
  }
  if (file.size > MAX_SOURCE_BYTES) throw new PhotoError('size')

  let bitmap
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
  } catch {
    throw new PhotoError('decode')
  }
  const scale = Math.min(1, MAX_EDGE / Math.max(bitmap.width, bitmap.height))
  const width = Math.max(1, Math.round(bitmap.width * scale))
  const height = Math.max(1, Math.round(bitmap.height * scale))
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new PhotoError('encode')
  ctx.drawImage(bitmap, 0, 0, width, height)
  bitmap.close?.()

  for (const quality of [0.85, 0.72, 0.6]) {
    let blob = await toBlob(canvas, 'image/webp', quality)
    if (!blob || blob.type !== 'image/webp') blob = await toBlob(canvas, 'image/jpeg', quality)
    if (blob && blob.size <= MAX_OUTPUT_BYTES && (blob.type === 'image/webp' || blob.type === 'image/jpeg')) {
      return { blob, type: blob.type, ext: blob.type === 'image/webp' ? 'webp' : 'jpg', width, height }
    }
  }
  throw new PhotoError('encode')
}

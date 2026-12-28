/** Pictures are kept inside drawings, so they are shrunk to fit browser storage. */
export const MAX_PICTURE_CHARS = 300_000
const MAX_SIDE = 480
export const MAX_TABLE_TEXT = 400

export const isPicture = (value: unknown): value is string =>
  typeof value === 'string' && value.startsWith('data:image/') && value.length <= MAX_PICTURE_CHARS

/** A chosen file as a small data address. */
export async function readPicture(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file)
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(bitmap.width * scale))
  canvas.height = Math.max(1, Math.round(bitmap.height * scale))
  const ctx = canvas.getContext('2d')
  ctx?.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close()
  if (!ctx) throw new Error('This browser could not read that picture')
  const src = canvas.toDataURL('image/webp', 0.85)
  if (!isPicture(src)) throw new Error('That picture is too large')
  return src
}

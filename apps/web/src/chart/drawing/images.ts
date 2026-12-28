/** Decoded pictures, shared by every chart. Painting is synchronous, loading is not. */
const images = new Map<string, HTMLImageElement>()
const listeners = new Set<() => void>()

export function onImageReady(listener: () => void): () => void {
  listeners.add(listener)
  return () => void listeners.delete(listener)
}

/** The picture once it can be painted; until then null, and listeners hear later. */
export function loadedImage(src: string): HTMLImageElement | null {
  let image = images.get(src)
  if (!image) {
    if (typeof Image === 'undefined' || !src.startsWith('data:image/')) return null
    image = new Image()
    image.onload = () => {
      for (const listener of listeners) listener()
    }
    image.src = src
    images.set(src, image)
  }
  return image.complete && image.naturalWidth > 0 ? image : null
}

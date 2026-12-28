/** Logo files by base asset; see assets/coins/NOTICE.txt for their origin. */
const FILES = import.meta.glob<string>('../assets/coins/*.svg', {
  eager: true,
  query: '?url',
  import: 'default',
})

const LOGOS = new Map(Object.entries(FILES).map(([path, url]) => [path.slice(path.lastIndexOf('/') + 1, -4), url]))

export function coinLogo(base: string): string | undefined {
  return LOGOS.get(base)
}

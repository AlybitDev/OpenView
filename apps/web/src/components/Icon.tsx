import type { ReactNode, SVGProps } from 'react'

/**
 * Hand-drawn 24px line icons for the chart shell. Everything is original: no
 * icon font, no borrowed artwork, and the stroke inherits `currentColor` so a
 * button only has to set its text colour.
 */
export type IconName =
  | 'alert'
  | 'arrows'
  | 'bell'
  | 'brush'
  | 'calendar'
  | 'camera'
  | 'candle'
  | 'channel'
  | 'chat'
  | 'check'
  | 'chevronDown'
  | 'chevronUp'
  | 'clock'
  | 'close'
  | 'cursor'
  | 'eraser'
  | 'eye'
  | 'eyeOff'
  | 'fib'
  | 'flatTopBottom'
  | 'forecast'
  | 'fullscreen'
  | 'globe'
  | 'heart'
  | 'help'
  | 'image'
  | 'indicator'
  | 'keep'
  | 'layers'
  | 'layout'
  | 'lock'
  | 'magnet'
  | 'measure'
  | 'moon'
  | 'more'
  | 'note'
  | 'patterns'
  | 'pause'
  | 'pencil'
  | 'pitchfork'
  | 'play'
  | 'plus'
  | 'redo'
  | 'replay'
  | 'rss'
  | 'search'
  | 'settings'
  | 'shapes'
  | 'star'
  | 'stepBack'
  | 'stepForward'
  | 'sun'
  | 'target'
  | 'text'
  | 'trash'
  | 'trade'
  | 'trendline'
  | 'undo'
  | 'zoom'
  | 'zoomOut'

const ICONS: Record<IconName, ReactNode> = {
  alert: (
    <>
      <path d="M6 9a6 6 0 0 1 12 0c0 5 2 6 2 6H4s2-1 2-6" />
      <path d="M10 19a2 2 0 0 0 4 0" />
    </>
  ),
  trade: (
    <>
      <path d="M7 20V4M3.500 7.500 7 4l3.500 3.500" />
      <path d="M17 4v16M13.500 16.500 17 20l3.500-3.500" />
    </>
  ),
  arrows: (
    <>
      <path d="M4 20 20 4" />
      <path d="M14 4h6v6" />
      <path d="M4 14v6h6" />
    </>
  ),
  bell: (
    <>
      <path d="M6 9a6 6 0 0 1 12 0c0 5 2 6 2 6H4s2-1 2-6" />
      <path d="M10 19a2 2 0 0 0 4 0" />
    </>
  ),
  brush: (
    <>
      <path d="M14 4.5 19.5 10 10 19.5H4.5V14z" />
      <path d="M4.5 19.5c0-2.5 1.4-3.2 3-3.2" />
      <path d="M13 6l5 5" />
    </>
  ),
  calendar: (
    <>
      <rect x="4" y="5" width="16" height="15" rx="2" />
      <path d="M4 10h16M8 3v4M16 3v4" />
    </>
  ),
  moon: <path d="M20 14.5A8 8 0 0 1 9.500 4a8 8 0 1 0 10.500 10.500Z" />,
  sun: (
    <>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2.5v2.5M12 19v2.5M2.500 12H5M19 12h2.500M5.300 5.300 7 7M17 17l1.700 1.700M18.700 5.300 17 7M7 17l-1.700 1.700" />
    </>
  ),
  camera: (
    <>
      <path d="M4 8h3l1.5-2h7L17 8h3v11H4z" />
      <circle cx="12" cy="13" r="3.2" />
    </>
  ),
  candle: (
    <>
      <path d="M7 3v4M7 17v4M17 5v3M17 16v5" />
      <rect x="4.5" y="7" width="5" height="10" rx=".6" />
      <rect x="14.5" y="8" width="5" height="8" rx=".6" />
    </>
  ),
  channel: (
    <>
      <path d="M3.5 16 14 5.5" />
      <path d="M10 18.5 20.5 8" />
    </>
  ),
  chat: (
    <>
      <path d="M4 5h16v11H9l-5 4z" />
      <path d="M8 9h8M8 12h5" />
    </>
  ),
  check: <path d="M5 12.5l4.5 4.5L19 6.5" />,
  chevronDown: <path d="M6 9l6 6 6-6" />,
  chevronUp: <path d="M6 15l6-6 6 6" />,
  clock: (
    <>
      <circle cx="12" cy="12" r="8" />
      <path d="M12 7v5.5l3.5 2" />
    </>
  ),
  close: <path d="M6 6l12 12M18 6 6 18" />,
  cursor: <path d="M5 2.8 19 12l-6.3 1.3L9.4 20z" fill="currentColor" />,
  eraser: (
    <>
      <path d="M4 16 13 7l5 5-9 9H5z" />
      <path d="M9 5l5 5M4 21h16" />
    </>
  ),
  eye: (
    <>
      <path d="M2 12s3.8-6 10-6 10 6 10 6-3.8 6-10 6-10-6-10-6z" />
      <circle cx="12" cy="12" r="2.4" />
    </>
  ),
  eyeOff: (
    <>
      <path d="M4 4l16 16" />
      <path d="M9.6 6.4A10.8 10.8 0 0 1 12 6c6.2 0 10 6 10 6a17 17 0 0 1-3 3.5M6.3 8.1A17 17 0 0 0 2 12s3.8 6 10 6a11 11 0 0 0 4-.8" />
    </>
  ),
  fib: (
    <>
      <path d="M4 6h16M4 12h16M4 18h16" />
      <path d="M6.5 4.5v3M6.5 10.5v3M6.5 16.5v3" />
    </>
  ),
  flatTopBottom: (
    <>
      <path d="M4 6h16" />
      <path d="M4 19 16 6" />
    </>
  ),
  forecast: (
    <>
      <path d="M3 19l6-6 4 3 8-9" />
      <path d="M15 7h6v6" />
    </>
  ),
  fullscreen: (
    <>
      <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />
    </>
  ),
  globe: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M3.5 12h17M12 3.5c2.5 2.4 3.8 5.3 3.8 8.5S14.5 18.1 12 20.5C9.5 18.1 8.2 15.2 8.2 12S9.5 5.9 12 3.5z" />
    </>
  ),
  heart: (
    <path d="M12 20S3.5 14.8 3.5 8.9A4.4 4.4 0 0 1 12 7a4.4 4.4 0 0 1 8.5 1.9C20.5 14.8 12 20 12 20z" />
  ),
  help: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M9.6 9.2A2.5 2.5 0 0 1 14.5 10c0 1.8-2.5 1.9-2.5 3.8" />
      <path d="M12 17.2v.2" />
    </>
  ),
  image: (
    <>
      <rect x="3.5" y="5" width="17" height="14" rx="2" />
      <circle cx="9" cy="10" r="1.4" />
      <path d="M4 17l5-5 4 4 3-3 4 4" />
    </>
  ),
  indicator: (
    <>
      <path d="M3 20V4M21 20H3" />
      <path d="M6 16l4-5 3 2 5-7" />
      <path d="M17 6h3v3" />
    </>
  ),
  keep: (
    <>
      <path d="M3 17.5 4 14 14 4l3.5 3.5-10 10z" />
      <path d="M12 6l3.5 3.5" />
      <rect x="13" y="15.5" width="8" height="5.5" rx="1.2" />
      <path d="M15 15.5v-1.3a2 2 0 0 1 4 0v1.3" />
    </>
  ),
  layers: (
    <>
      <path d="M12 3 3 8l9 5 9-5z" />
      <path d="M3 12.5 12 17.5 21 12.5M3 17 12 22 21 17" />
    </>
  ),
  layout: (
    <>
      <rect x="3.5" y="4.5" width="17" height="15" rx="2" />
      <path d="M3.5 14.5h17M14 4.5v10" />
    </>
  ),
  lock: (
    <>
      <rect x="5" y="10" width="14" height="10" rx="2" />
      <path d="M8.5 10V7.5a3.5 3.5 0 0 1 7 0V10" />
      <path d="M12 14v2" />
    </>
  ),
  magnet: (
    <>
      <path d="M5 4v8a7 7 0 0 0 14 0V4h-4v8a3 3 0 0 1-6 0V4z" />
      <path d="M5 8h4M15 8h4" />
    </>
  ),
  measure: (
    <>
      <path d="M3 16.5 16.5 3 21 7.5 7.5 21z" />
      <path d="M6.5 13l2 2M9.5 10l3 3M12.5 7l2 2" />
    </>
  ),
  more: (
    <>
      <circle cx="5" cy="12" r="1.6" fill="currentColor" />
      <circle cx="12" cy="12" r="1.6" fill="currentColor" />
      <circle cx="19" cy="12" r="1.6" fill="currentColor" />
    </>
  ),
  note: (
    <>
      <rect x="4" y="4" width="16" height="16" rx="2" />
      <path d="M8 9h8M8 13h8M8 17h5" />
    </>
  ),
  patterns: (
    <>
      <path d="M3 19l5-8 5 4 8-10" />
      <circle cx="3" cy="19" r="1.4" />
      <circle cx="8" cy="11" r="1.4" />
      <circle cx="13" cy="15" r="1.4" />
      <circle cx="21" cy="5" r="1.4" />
    </>
  ),
  pencil: (
    <>
      <path d="M4 20l1.2-4.2L16.5 4.5l3 3L8.2 18.8z" />
      <path d="M14.5 6.5l3 3M4 20h5" />
    </>
  ),
  pitchfork: (
    <>
      <path d="M3 17 21 13.6" />
      <path d="M8 21 21 18.6" />
      <path d="M14 10 21 8.7" />
      <path d="M8 21 14 10" />
    </>
  ),
  plus: <path d="M12 5v14M5 12h14" />,
  redo: (
    <>
      <path d="M4 17c0-4 3-7 8-7h8" />
      <path d="M16 6l4 4-4 4" />
    </>
  ),
  replay: (
    <>
      <path d="M6 5v14M12 5v14" />
      <path d="M6 5l6 7-6 7M12 5l6 7-6 7" />
    </>
  ),
  play: <path d="M8 5.5 19 12 8 18.5z" />,
  pause: <path d="M8 5.5v13M16 5.5v13" />,
  stepBack: (
    <>
      <path d="M5 5v14" />
      <path d="M19 5 9 12l10 7z" />
    </>
  ),
  stepForward: (
    <>
      <path d="M19 5v14" />
      <path d="M5 5l10 7-10 7z" />
    </>
  ),
  rss: (
    <>
      <circle cx="6" cy="18" r="1.6" fill="currentColor" />
      <path d="M5 11a8 8 0 0 1 8 8M5 5a14 14 0 0 1 14 14" />
    </>
  ),
  search: (
    <>
      <circle cx="11" cy="11" r="6.5" />
      <path d="M16 16l4 4" />
    </>
  ),
  settings: (
    <>
      <circle cx="12" cy="12" r="3" />
      <path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M18.7 5.3l-2.1 2.1M7.4 16.6l-2.1 2.1" />
    </>
  ),
  shapes: (
    <>
      <rect x="3.5" y="10" width="9" height="9" rx="1" />
      <path d="M15 3.5 21 13h-6z" />
    </>
  ),
  star: (
    <path d="m12 3 2.7 5.7 6.3.8-4.6 4.4 1.2 6.1-5.6-3-5.6 3 1.2-6.1L3 9.5l6.3-.8z" />
  ),
  target: (
    <>
      <circle cx="12" cy="12" r="7.5" />
      <circle cx="12" cy="12" r="2.2" />
      <path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3" />
    </>
  ),
  text: (
    <>
      <path d="M4 5h16M12 5v15M8.5 20h7" />
    </>
  ),
  trash: (
    <>
      <path d="M4 7h16M9 7V4h6v3M6 7l1 14h10l1-14" />
      <path d="M10 11v6M14 11v6" />
    </>
  ),
  trendline: (
    <>
      <path d="M4 19 20 5" />
      <circle cx="4" cy="19" r="1.7" />
      <circle cx="20" cy="5" r="1.7" />
    </>
  ),
  undo: (
    <>
      <path d="M20 17c0-4-3-7-8-7H4" />
      <path d="M8 6l-4 4 4 4" />
    </>
  ),
  zoom: (
    <>
      <circle cx="11" cy="11" r="6.5" />
      <path d="M16 16l4 4M8.5 11h5M11 8.5v5" />
    </>
  ),
  zoomOut: (
    <>
      <circle cx="11" cy="11" r="6.5" />
      <path d="M16 16l4 4M8.5 11h5" />
    </>
  ),
}

interface IconProps extends Omit<SVGProps<SVGSVGElement>, 'name'> {
  name: IconName
  size?: number
}

export function Icon({ name, size = 20, ...rest }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth={1.5}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      {...rest}
    >
      {ICONS[name]}
    </svg>
  )
}

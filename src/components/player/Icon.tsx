import type { ReactNode } from 'react'

const fill = { fill: 'currentColor', stroke: 'none' }
const PATHS = {
  play: <path {...fill} d="M8 5.2v13.6c0 .8.9 1.3 1.5.9l10-6.8c.6-.4.6-1.3 0-1.7l-10-6.9C8.9 3.900 8 4.4 8 5.2z" />,
  pause: (
    <>
      <rect {...fill} x="6.5" y="5" width="4" height="14" rx="1.2" />
      <rect {...fill} x="13.5" y="5" width="4" height="14" rx="1.2" />
    </>
  ),
  next: <path {...fill} d="M5 6v12l9-6zM16 6h2.5v12H16z" />,
  prev: <path {...fill} d="M19 6v12l-9-6zM8 6H5.5v12H8z" />,
  close: <path d="m6 9 6 6 6-6" />,
  queue: <path d="M4 7h16M4 12h10M4 17h7M17 13v6M14.5 16.5 17 19l2.5-2.5" />,
  shuffle: <path d="M3 7h3c5 0 6 10 11 10h4M3 17h3c2 0 3.3-1.6 4.5-3.5M13.5 9.5C14.500 8 15.500 7 17 7h4M18.5 4.5 21 7l-2.5 2.5M18.5 14.5 21 17l-2.5 2.5" />,
  repeat: <path d="M4 12V9a3 3 0 0 1 3-3h12M16.5 3.5 19 6l-2.5 2.5M20 12v3a3 3 0 0 1-3 3H5M7.5 20.5 5 18l2.5-2.5" />,
  up: <path d="m7 14 5-5 5 5" />,
  down: <path d="m7 10 5 5 5-5" />,
  x: <path d="M7 7l10 10M17 7 7 17" />,
  send: <path d="M20.5 3.5 3.5 10.2l6.3 2.9 2.9 6.4zM9.8 13.1l4.4-4.4" />,
  plus: <path d="M12 5v14M5 12h14" />,
  timer: <path d="M19.5 14.5A8 8 0 1 1 10 4.500a6.500 6.500 0 0 0 9.500 10z" />,
  look: <path d="M2.500 12c2-6 4-6 6 0s4 6 6 0 4-6 7 0" />,
  bars: <path d="M4 10v4M8 6v12M12 9v6M16 4v16M20 10v4" />,
  set: (
    <>
      <path d="M4 7h9M17 7h3M4 17h3M11 17h9" />
      <circle cx="15" cy="7" r="2" />
      <circle cx="9" cy="17" r="2" />
    </>
  ),
  v0: <path d="M5 10v4h3l4 3.5v-11L8 10zM15.5 10a3 3 0 0 1 0 4" />,
  v1: <path d="M3 10v4h3l4 3.5v-11L6 10zM13.5 10a3 3 0 0 1 0 4M16 7.5a6.5 6.5 0 0 1 0 9" />,
  add: <path d="M4 7h12M4 12h12M4 17h6M17 14v6M14 17h6" />,
  more: (
    <>
      <circle {...fill} cx="5" cy="12" r="1.8" />
      <circle {...fill} cx="12" cy="12" r="1.8" />
      <circle {...fill} cx="19" cy="12" r="1.8" />
    </>
  ),
} satisfies Record<string, ReactNode>

export type IconName = keyof typeof PATHS

export function Icon({ name, size = 22 }: { name: IconName; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {PATHS[name]}
    </svg>
  )
}

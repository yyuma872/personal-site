// Мелкие значки раздела (линейные, 20x20 как в AppShell).
const props = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.5, strokeLinecap: 'round', strokeLinejoin: 'round', viewBox: '0 0 20 20', 'aria-hidden': true } as const

export const IconPlus = ({ size = 16 }: { size?: number }) => (
  <svg width={size} height={size} {...props}><path d="M10 4.5v11M4.5 10h11" /></svg>
)
export const IconChevron = ({ size = 14 }: { size?: number }) => (
  <svg width={size} height={size} {...props}><path d="m7.5 4.5 5.5 5.5-5.5 5.5" /></svg>
)
export const IconPanel = ({ size = 20 }: { size?: number }) => (
  <svg width={size} height={size} {...props}><rect x="2.5" y="3.5" width="15" height="13" rx="2.5" /><path d="M7.5 3.5v13" /></svg>
)
export const IconDoc = ({ size = 16 }: { size?: number }) => (
  <svg width={size} height={size} {...props}><path d="M5 2.5h6.5L15.5 6.5V17a.5.5 0 0 1-.5.5H5a.5.5 0 0 1-.5-.5V3a.5.5 0 0 1 .5-.5z" /><path d="M11.5 2.5v4h4M7.5 11h5M7.5 14h5" /></svg>
)
export const IconTrash = ({ size = 16 }: { size?: number }) => (
  <svg width={size} height={size} {...props}><path d="M4 6h12M8 6V4h4v2M5.5 6l.7 10h7.6l.7-10M8.5 9v4.5M11.5 9v4.5" /></svg>
)
export const IconSearch = ({ size = 18 }: { size?: number }) => (
  <svg width={size} height={size} {...props}><circle cx="9" cy="9" r="5.5" /><path d="m13 13 4 4" /></svg>
)
export const IconMore = ({ size = 16 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 20 20" fill="currentColor" aria-hidden="true"><circle cx="4.5" cy="10" r="1.4" /><circle cx="10" cy="10" r="1.4" /><circle cx="15.5" cy="10" r="1.4" /></svg>
)
export const IconDownload = ({ size = 16 }: { size?: number }) => (
  <svg width={size} height={size} {...props}><path d="M10 3.5v9M6.5 9.5 10 13l3.5-3.5M4 16h12" /></svg>
)
export const IconFolder = ({ size = 16 }: { size?: number }) => (
  <svg width={size} height={size} {...props}><path d="M2.5 5.5a1.5 1.5 0 0 1 1.5-1.5h3.6l1.9 2h6.5a1.5 1.5 0 0 1 1.5 1.5v7a1.5 1.5 0 0 1-1.5 1.5H4a1.5 1.5 0 0 1-1.5-1.5z" /></svg>
)
export const IconLock = ({ size = 16 }: { size?: number }) => (
  <svg width={size} height={size} {...props}><rect x="4" y="9" width="12" height="8.5" rx="2" /><path d="M6.5 9V6.5a3.5 3.5 0 0 1 7 0V9" /></svg>
)
export const IconEye = ({ size = 18, off = false }: { size?: number; off?: boolean }) => (
  <svg width={size} height={size} {...props}><path d="M2.5 10s2.8-5 7.5-5 7.5 5 7.5 5-2.8 5-7.5 5-7.5-5-7.5-5z" /><circle cx="10" cy="10" r="2.2" />{off && <path d="M3.5 3.5l13 13" />}</svg>
)
export const IconCopy = ({ size = 18 }: { size?: number }) => (
  <svg width={size} height={size} {...props}><rect x="7" y="7" width="9.5" height="9.5" rx="2" /><path d="M13 7V5.5a2 2 0 0 0-2-2H5.5a2 2 0 0 0-2 2V11a2 2 0 0 0 2 2H7" /></svg>
)
export const IconClose = ({ size = 12 }: { size?: number }) => (
  <svg width={size} height={size} {...props}><path d="m5 5 10 10M15 5 5 15" /></svg>
)
export const IconGraph = ({ size = 16 }: { size?: number }) => (
  <svg width={size} height={size} {...props}><circle cx="5" cy="14.5" r="2" /><circle cx="15" cy="15" r="2" /><circle cx="11" cy="5" r="2.5" /><path d="m6 12.8 3.8-5.7M11.8 7.4l2.5 5.7M7 14.6l6 .3" /></svg>
)

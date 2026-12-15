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

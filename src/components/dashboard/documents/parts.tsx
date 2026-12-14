import type { DocItem } from '@/lib/documents'

const I = {
  lock: (
    <>
      <rect x="4" y="9" width="12" height="8" rx="2" />
      <path d="M7 9V6.5a3 3 0 0 1 6 0V9" />
    </>
  ),
  search: (
    <>
      <circle cx="9" cy="9" r="5.5" />
      <path d="m13.2 13.2 3.3 3.3" />
    </>
  ),
  list: <path d="M3.5 5.5h13M3.5 10h13M3.5 14.5h13" />,
  grid: (
    <>
      <rect x="3.5" y="3.5" width="5.5" height="5.5" rx="1.2" />
      <rect x="11" y="3.5" width="5.5" height="5.5" rx="1.2" />
      <rect x="3.5" y="11" width="5.5" height="5.5" rx="1.2" />
      <rect x="11" y="11" width="5.5" height="5.5" rx="1.2" />
    </>
  ),
  up: <path d="M10 13V4M6.5 7.2 10 3.7l3.5 3.5M4 13.5v1.5a1.5 1.5 0 0 0 1.5 1.5h9a1.5 1.5 0 0 0 1.5-1.5v-1.5" />,
  down: <path d="M10 3.5v9M6.5 9.3 10 12.8l3.5-3.5M4 14v1a1.5 1.5 0 0 0 1.5 1.5h9A1.5 1.5 0 0 0 16 15v-1" />,
  pen: (
    <>
      <path d="m4 16 .6-3.4L13 4.2a1.6 1.6 0 0 1 2.3 0l.5.5a1.6 1.6 0 0 1 0 2.3L7.4 15.4z" />
      <path d="m11.6 5.6 2.8 2.8" />
    </>
  ),
  trash: <path d="M4 6h12M8 6V4.5A1 1 0 0 1 9 3.5h2a1 1 0 0 1 1 1V6M5.5 6l.7 9.2a1.2 1.2 0 0 0 1.2 1.1h5.2a1.2 1.2 0 0 0 1.2-1.1L14.5 6" />,
  close: <path d="M5 5l10 10M15 5 5 15" />,
  check: <path d="m4.5 10.5 3.5 3.5 7.5-8" />,
  file: (
    <>
      <path d="M5 2.5h6.5L15.5 6.5V17a.5.5 0 0 1-.5.5H5a.5.5 0 0 1-.5-.5V3a.5.5 0 0 1 .5-.5z" />
      <path d="M11.5 2.5v4h4" />
    </>
  ),
}

export function Ico({ n, size = 18 }: { n: keyof typeof I; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {I[n]}
    </svg>
  )
}

export function EncBadge() {
  return (
    <span className="enc" data-encrypted-badge="" role="img" aria-label="Файл зашифрован, название зашифровано">
      <Ico n="lock" size={16} />
      <span className="tip" aria-hidden="true">
        Файл зашифрован, название зашифровано
      </span>
    </span>
  )
}

// Условная первая страница для списка и сетки: настоящий файл расшифровывается только в предпросмотре.
const LINES = [92, 100, 78, 96, 64, 100, 86, 52, 94]
export function Paper({ doc }: { doc: DocItem }) {
  const img = doc.mime.startsWith('image/')
  let body
  if (doc.category === 'certificate' || img) {
    body = (
      <div className="pp-frame">
        <i className="h" style={{ width: '70%' }} />
        <i style={{ width: '88%' }} />
        <div className="pp-seal" />
        <i style={{ width: '56%' }} />
        <i style={{ width: '40%' }} />
      </div>
    )
  } else if (doc.category === 'resume') {
    body = (
      <>
        <div className="pp-top">
          <div className="pp-av" />
          <div>
            <i className="h" style={{ width: '80%' }} />
            <i style={{ width: '56%' }} />
          </div>
        </div>
        <div className="pp-lines">
          {LINES.slice(0, 7).map((w, i) => (
            <i key={i} style={{ width: `${w}%` }} />
          ))}
        </div>
      </>
    )
  } else {
    body = (
      <>
        <i className="h" style={{ width: '46%' }} />
        <div className="pp-lines">
          {LINES.map((w, i) => (
            <i key={i} style={{ width: `${w}%` }} />
          ))}
        </div>
        <div className="pp-sigs">
          <i />
          <i />
        </div>
      </>
    )
  }
  return (
    <div className={`paper ${img ? 'is-img' : ''}`} aria-hidden="true">
      {body}
    </div>
  )
}

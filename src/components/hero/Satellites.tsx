import { getTranslations } from 'next-intl/server'
import { Link } from '@/i18n/navigation'

const Arrow = () => (
  <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
    <path d="M3 8h10M9 4l4 4-4 4" stroke="currentColor" strokeWidth="1.6" fill="none" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
)

// Значок портфолио: стрелка «выкатить» из точек, как облако частиц в миниатюре.
const PF_ON = new Set(['5,0', '4,1', '5,1', '6,1', '3,2', '5,2', '7,2', '5,3', '5,4', '2,5', '3,5', '4,5', '5,5', '6,5', '7,5', '8,5'])
const PF_DOTS = Array.from({ length: 66 }, (_, i) => [i % 11, Math.floor(i / 11)] as const)
const PfGlyph = () => (
  <svg viewBox="0 0 110 60" aria-hidden="true">
    {PF_DOTS.map(([x, y]) => {
      const on = PF_ON.has(`${x},${y}`)
      return <circle key={`${x}-${y}`} cx={5 + x * 10} cy={5 + y * 10} r={on ? 3.4 : 1.6} className={on ? 'on' : undefined} />
    })}
  </svg>
)

// Спутники под дугой: «Что я делаю?» (терминал с задачами), питч по центру, портфолио.
export async function Satellites() {
  const t = await getTranslations('home')
  const common = await getTranslations('common')
  const pv = t.raw('pv') as [string, string][]
  const pitch = t.raw('pitch') as [string, string]
  return (
    <div className="wrap sats">
      <a className="sat-card sat-what" href="#build">
        <span className="pv" aria-hidden="true">
          <span className="pv-bar"><i /><i /><i /></span>
          {pv.map(([k, v]) => (
            <span key={k} className="pv-row">
              <b>▸ {k}</b>
              {v ? <span className="ok">✓ {v}</span> : <span className="run" />}
            </span>
          ))}
        </span>
        <span className="sat-title">{t('what')}<span className="ar"><Arrow /></span></span>
      </a>
      <p className="pitch">
        {pitch[0]} <span className="acc">{pitch[1]}</span>
        <span className="pitch-meta">{t('pitchMeta')}</span>
      </p>
      <Link className="sat-card sat-pf" href="/portfolio" data-portfolio-link="">
        <span className="pf-glyph" aria-hidden="true"><PfGlyph /><span className="stk">{t('pfStack')}</span></span>
        <span className="sat-title"><span>[{common('portfolio')}] {t('pfMore')}</span><span className="ar"><Arrow /></span></span>
      </Link>
    </div>
  )
}

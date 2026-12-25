import Link from 'next/link'
import { Stage } from './Stage'

export type LostText = { h1: string; lead: string; home: string; works: string }

// 404. Без провайдера переводов: этим же пользуется global-not-found, где локаль берётся из адреса.
export function Lost({ locale, text }: { locale: string; text: LostText }) {
  return (
    <Stage kind="lost">
      <section className="lost">
        <canvas className="dn" data-big="" data-seed="3" aria-hidden="true" />
        <canvas id="n404" aria-hidden="true" />
        <div>
          <h1>{text.h1}</h1>
          <p>{text.lead}</p>
          <div className="row">
            <Link className="lbtn inv" href={`/${locale}`} prefetch={false}>
              {text.home}
            </Link>
            <Link className="lbtn line" href={`/${locale}/portfolio`} prefetch={false}>
              {text.works}
            </Link>
          </div>
        </div>
      </section>
    </Stage>
  )
}

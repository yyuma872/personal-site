import { getTranslations } from 'next-intl/server'
import { Link } from '@/i18n/navigation'
import { robotoFlex } from '@/styles/public-fonts'
import { LandingRoot } from './LandingRoot'
import { BotDemo } from './BotDemo'
import { SlotsDemo } from './SlotsDemo'
import { LeadForm } from './LeadForm'
import { CookieButton } from '@/components/shell/CookieNotice'
import { leadsStored } from '@/lib/leads-mode'

const ORBS = [
  { size: 'min(150vw,1500px)', style: { animationDuration: '120s' }, dot: undefined },
  { size: 'min(112vw,1080px)', style: { animationDuration: '80s', animationDirection: 'reverse', rotate: '70deg' }, dot: '16px' },
  { size: 'min(78vw,720px)', style: { animationDuration: '56s', rotate: '-40deg' }, dot: '9px' },
] as const

// Главная по макету design/mockups/16-site.html. Разметка статическая, движение — в engine/.
export async function Landing() {
  const t = await getTranslations('home')
  const gate = t.raw('gate') as [string, string]
  const acts = t.raw('acts') as { h: string; side: string; p: string }[]
  const all = t.raw('works.all.title') as [string, string]

  return (
    <LandingRoot wordFont={robotoFlex.style.fontFamily}>
      <main id="main">
        <section id="stage" aria-label={t('stageLabel')}>
          <div id="pin">
            <div id="sky">
              {ORBS.map((orb) => (
                <div key={orb.size} className="orb" style={{ width: orb.size, height: orb.size, ...orb.style }}>
                  <b style={orb.dot ? ({ '--s': orb.dot } as React.CSSProperties) : undefined} />
                </div>
              ))}
              <div id="glow" />
            </div>
            <div id="flood">
              <canvas className="rel" aria-hidden="true" />
            </div>
            <a id="gate" href="#ask">
              <span>
                {gate[0]}
                <br />
                {gate[1]}
              </span>
            </a>
            <div id="disc" />
            <canvas id="px" aria-hidden="true" />
            <div className="hero" id="hero">
              <h1 className="sr">{t('h1Sr')}</h1>
              <p className="sum">{t('sum')}</p>
            </div>
            {acts.map((act) => (
              <div key={act.h} className="act">
                <h2>{act.h}</h2>
                <small>{act.side}</small>
                <p>{act.p}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="paper" id="wk" aria-label={t('works.h')}>
          <i id="works" />
          <div id="hrun">
            <div id="hpin">
              <div id="world">
                <div id="dust" />
              </div>
              <div id="limb" />
              <div id="trk">
                <div className="head">
                  <h2>{t('works.h')}</h2>
                  <p>{t('works.lead')}</p>
                </div>
                <article className="b b1" data-glass="0">
                  <div className="site">
                    <div className="in">
                      <div className="t">
                        <h4 className="w">{t('works.site.title')}</h4>
                        <p>{t('works.site.text')}</p>
                        <span>{t('works.site.button')}</span>
                      </div>
                      <div className="pic">
                        <canvas className="di" data-m="1" style={{ zIndex: 0 }} aria-hidden="true" />
                      </div>
                    </div>
                  </div>
                  <div className="cap">
                    <h3>{t('works.site.cap')}</h3>
                    <p>{t('works.site.capText')}</p>
                  </div>
                </article>
                <article className="b b2" data-glass="1">
                  <BotDemo />
                </article>
                <article className="b b3" data-glass="3">
                  <SlotsDemo />
                </article>
                <article className="b b4" data-glass="3">
                  <div className="pad">
                    <h3>{t('works.stock.title')}</h3>
                    <p>{t('works.stock.text')}</p>
                  </div>
                  <canvas className="di" data-m="2" aria-hidden="true" />
                </article>
                <article className="b b5" data-glass="1">
                  <canvas className="di" data-m="3" aria-hidden="true" />
                  <div className="cap">
                    <h3>
                      {all[0]}
                      <br />
                      {all[1]}
                    </h3>
                    <Link className="lbtn inv" href="/portfolio" prefetch={false}>
                      {t('works.all.link')}
                    </Link>
                  </div>
                </article>
              </div>
              <div id="hbar" aria-hidden="true">
                <i />
              </div>
            </div>
          </div>
          <div id="hend" />
        </section>

        <section className="me" id="me">
          <canvas id="face" aria-hidden="true" />
          <div className="txt">
            <h2>{t('me.h')}</h2>
            <div className="row">
              <Link className="lbtn inv" href="/resume" prefetch={false}>
                {t('me.resume')}
              </Link>
            </div>
          </div>
        </section>

        <section className="ask" id="ask">
          <canvas className="rel" aria-hidden="true" />
          <canvas id="plane" aria-hidden="true" />
          <div className="g">
            <div>
              <h2>{t('ask.h')}</h2>
              <div id="pad" />
            </div>
            <LeadForm store={leadsStored()} />
          </div>
          <footer>
            <span>{t('footer.copy')}</span>
            <nav aria-label={t('footer.label')}>
              <Link className="lnk" href="/privacy" prefetch={false}>
                {t('footer.privacy')}
              </Link>
              <Link className="lnk" href="/terms" prefetch={false}>
                {t('footer.terms')}
              </Link>
              <CookieButton />
            </nav>
          </footer>
        </section>
      </main>
    </LandingRoot>
  )
}

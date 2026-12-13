import { getTranslations } from 'next-intl/server'

// Собираю продукт целиком: команды-строки $ site, $ bot, $ mini-app, $ deploy. Облако частиц здесь не меняется.
export async function Services() {
  const t = await getTranslations('home')
  const cmds = t.raw('cmds') as [string, string][]
  return (
    <section className="sec build" data-section="build" id="build">
      <div className="wrap">
        <p className="label">{t('buildLabel')}</p>
        <h2>{t.rich('buildH', { hl: (c) => <em className="hl">{c}</em> })}</h2>
        <div className="cmds">
          {cmds.map(([k, v]) => (
            <p key={k} className="cmd"><span className="k">{k}</span><span className="v">{v}</span></p>
          ))}
        </div>
      </div>
    </section>
  )
}

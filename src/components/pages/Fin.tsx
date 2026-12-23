import { getTranslations } from 'next-intl/server'
import { SiteFooter } from '@/components/shell/SiteFooter'
import { Link } from '@/i18n/navigation'

// Конец страницы: горизонт и купол «Оставить заявку», как на главной. Подвал идёт следом.
export async function Fin({ title, text }: { title: string; text: string }) {
  const t = await getTranslations('home')
  const gate = t.raw('gate') as [string, string]
  return (
    <section className="fin">
      <h2>{title}</h2>
      <p>{text}</p>
      <div className="dome">
        <Link href="/#ask" prefetch={false}>
          <span>
            {gate[0]}
            <br />
            {gate[1]}
          </span>
        </Link>
        <i />
      </div>
      <SiteFooter />
    </section>
  )
}

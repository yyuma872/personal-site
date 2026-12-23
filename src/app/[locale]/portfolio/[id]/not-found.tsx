import { getLocale, getTranslations } from 'next-intl/server'
import { Lost, type LostText } from '@/components/pages/Lost'

// Нет такой работы (удалена или снята с сайта): та же страница 404, уже внутри макета сайта с меню.
export default async function NotFound() {
  const t = await getTranslations('notFound')
  const text: LostText = { h1: t('h1'), lead: t('lead'), home: t('home'), works: t('works') }
  return <Lost locale={await getLocale()} text={text} />
}

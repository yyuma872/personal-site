import { describe, expect, it } from 'vitest'
import { alternatesFor, resolveSiteUrl, sitemapEntries, PUBLIC_PATHS } from '@/lib/seo'
import { isForeignLocale } from '@/i18n/foreign-locale'
import robots from '@/app/robots'
import { iconSvg } from '@/lib/og'
import { MONOGRAM } from '@/config/site'

describe('resolveSiteUrl', () => {
  it('берёт NEXT_PUBLIC_SITE_URL без хвостового слэша', () => {
    expect(resolveSiteUrl('https://deploy.example/', undefined)).toBe('https://deploy.example')
  })
  it('без переменной берёт домен продакшена Vercel', () => {
    expect(resolveSiteUrl(undefined, 'site.vercel.app')).toBe('https://site.vercel.app')
  })
  it('без обеих переменных — localhost', () => {
    expect(resolveSiteUrl('  ', undefined)).toBe('http://localhost:3000')
  })
})

describe('alternatesFor', () => {
  it('canonical на свою локаль, языки ru и en, x-default на ru', () => {
    expect(alternatesFor('en', '/portfolio')).toEqual({
      canonical: '/en/portfolio',
      languages: { ru: '/ru/portfolio', en: '/en/portfolio', 'x-default': '/ru/portfolio' },
    })
  })
  it('главная без хвоста', () => {
    expect(alternatesFor('ru', '').canonical).toBe('/ru')
  })
})

describe('sitemap', () => {
  it('каждый публичный путь на ru и en с альтернативами', () => {
    const list = sitemapEntries('https://x.example')
    expect(list).toHaveLength(PUBLIC_PATHS.length * 2)
    expect(list.map((e) => e.url)).toContain('https://x.example/en/resume')
    const ruHome = list.find((e) => e.url === 'https://x.example/ru')
    expect(ruHome?.alternates?.languages).toEqual({ ru: 'https://x.example/ru', en: 'https://x.example/en' })
  })
})

describe('robots', () => {
  it('закрывает /dashboard и /api, указывает sitemap', () => {
    const r = robots()
    const rule = Array.isArray(r.rules) ? r.rules[0] : r.rules
    expect(rule.disallow).toEqual(expect.arrayContaining(['/dashboard', '/api']))
    expect(String(r.sitemap)).toMatch(/\/sitemap\.xml$/)
  })
})

describe('isForeignLocale', () => {
  it('код языка вне routing.locales — чужая локаль', () => {
    expect(isForeignLocale('/de')).toBe(true)
    expect(isForeignLocale('/de/portfolio')).toBe(true)
    expect(isForeignLocale('/pt-BR')).toBe(true)
  })
  it('свои локали, корень и обычные пути — нет', () => {
    for (const p of ['/', '/ru', '/en/resume', '/portfolio', '/privacy']) expect(isForeignLocale(p), p).toBe(false)
  })
})

describe('iconSvg', () => {
  it('монограмма лаймом на тёмном фоне, спецсимволы экранированы', () => {
    const svg = iconSvg(MONOGRAM)
    expect(svg).toContain(`>${MONOGRAM}</text>`)
    expect(svg).toContain('fill="#C8FF2E"')
    expect(svg).toContain('fill="#0B0C0A"')
    expect(iconSvg('<&>')).toContain('&#60;&#38;&#62;')
  })
})

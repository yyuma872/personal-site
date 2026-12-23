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
  it('соглашение и страницы работ тоже в карте', () => {
    const urls = sitemapEntries('https://x.example', ['/portfolio/w1']).map((e) => e.url)
    for (const l of ['ru', 'en']) {
      expect(urls).toContain(`https://x.example/${l}/terms`)
      expect(urls).toContain(`https://x.example/${l}/portfolio/w1`)
    }
    expect(alternatesFor('en', '/portfolio/w1').canonical).toBe('/en/portfolio/w1')
  })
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
  it('монограмма белым на чёрном с синим горизонтом, без лайма, спецсимволы экранированы', () => {
    const svg = iconSvg(MONOGRAM)
    expect(svg).toContain(`>${MONOGRAM}</text>`)
    expect(svg).toContain('fill="#050509"')
    expect(svg).toContain('fill="#1B34FF"')
    expect(svg).toContain('fill="#FFFFFF"')
    expect(svg.toUpperCase()).not.toContain('#C8FF2E')
    expect(iconSvg('<&>')).toContain('&#60;&#38;&#62;')
  })
})

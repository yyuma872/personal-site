import { describe, expect, it } from 'vitest'
import { NextRequest } from 'next/server'
import proxy, { config } from '@/proxy'

const run = (path: string, cookie?: string) =>
  proxy(new NextRequest(`http://localhost:3000${path}`, { headers: cookie ? { cookie } : {} }))

const matches = (path: string) => new RegExp(`^${config.matcher}$`).test(path)

describe('proxy: кабинет', () => {
  it.each(['/dashboard', '/dashboard/documents'])('%s без cookie сессии уводит на /dashboard/login', (path) => {
    const res = run(path)
    expect(res.status).toBe(307)
    expect(new URL(res.headers.get('location')!).pathname).toBe('/dashboard/login')
  })

  it('/dashboard/login открывается без cookie и без префикса локали', () => {
    const res = run('/dashboard/login')
    expect(res.headers.get('location')).toBeNull()
    expect(res.headers.get('x-middleware-next')).toBe('1')
  })

  it.each(['better-auth.session_token=t', '__Secure-better-auth.session_token=t'])(
    'с cookie %s пропускает дальше (настоящая проверка — requireOwner на сервере)',
    (cookie) => {
      const res = run('/dashboard', cookie)
      expect(res.headers.get('location')).toBeNull()
      expect(res.headers.get('x-middleware-next')).toBe('1')
    },
  )

  it('не трогает /dashboardx и сайт: / по-прежнему уводит на локаль', () => {
    expect(new URL(run('/').headers.get('location')!).pathname).toBe('/ru')
    expect(new URL(run('/dashboardx').headers.get('location')!).pathname).toBe('/ru/dashboardx')
  })

  it('matcher не трогает /media (картинки работ без языка)', () => {
    expect(matches('/media/works/w1/a.png')).toBe(false)
    expect(matches('/media/works/w1')).toBe(false)
  })

  it('matcher покрывает кабинет', () => {
    expect(matches('/dashboard')).toBe(true)
    expect(matches('/dashboard/login')).toBe(true)
  })
})

describe('proxy: чужая локаль', () => {
  it.each(['/de', '/fr/portfolio/w1'])('%s переписывается на общую 404, без редиректа на /ru', (path) => {
    const res = run(path)
    expect(res.headers.get('location')).toBeNull()
    expect(new URL(res.headers.get('x-middleware-rewrite')!).pathname).toBe(`/${path.split('/')[1]}`)
  })
})

import { describe, expect, it } from 'vitest'
import { idFromHash, typeFromHash, type ShownWork } from '@/components/portfolio/types'

const w = (id: string): ShownWork => ({ id, title: id, type: 'web', summary: '', cover: 'site-0', year: 2026, stack: [] })

describe('хэши портфолио', () => {
  it('#web, #bot, #app выбирают тип, #site и #miniapp их синонимы', () => {
    expect(typeFromHash('#web')).toBe('web')
    expect(typeFromHash('#site')).toBe('web')
    expect(typeFromHash('#bot')).toBe('bot')
    expect(typeFromHash('#app')).toBe('app')
    expect(typeFromHash('#miniapp')).toBe('app')
    expect(typeFromHash('#w3')).toBeNull()
    expect(typeFromHash('')).toBeNull()
  })

  it('#wN даёт id только существующей работы', () => {
    const list = [w('w1'), w('w2')]
    expect(idFromHash('#w2', list)).toBe('w2')
    expect(idFromHash('#w9', list)).toBeNull()
    expect(idFromHash('#web', list)).toBeNull()
    expect(idFromHash('', list)).toBeNull()
  })
})

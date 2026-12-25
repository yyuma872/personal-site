import { describe, expect, it } from 'vitest'
import { leadInput } from '@/lib/leads'

const ok = { kind: 'site', name: 'Айдана', contact: '@aidana', task: 'Нужен сайт', consent: true, locale: 'ru', website: '' }

describe('leadInput', () => {
  it('принимает заявку по контракту, пробелы по краям срезает', () => {
    expect(leadInput.parse({ ...ok, name: '  Айдана ', task: '' })).toEqual({ ...ok, task: '' })
  })

  it.each([
    ['kind', 'сайт'],
    ['name', '   '],
    ['name', 'а'.repeat(81)],
    ['contact', 'ab'],
    ['contact', 'a'.repeat(121)],
    ['task', 'a'.repeat(2001)],
    ['consent', false],
    ['locale', 'kk'],
    ['website', 'http://spam.example'],
  ])('отклоняет поле %s = %j', (field, value) => {
    const result = leadInput.safeParse({ ...ok, [field]: value })
    expect(result.success).toBe(false)
    expect(result.error!.issues.map((i) => i.path[0])).toContain(field)
  })
})

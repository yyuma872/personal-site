import { describe, expect, it } from 'vitest'
import * as resumeModule from '@/content/resume'
import { ORBIT, resumePdf, STACK } from '@/content/resume'
import ru from '../../messages/ru.json'
import en from '../../messages/en.json'

describe('резюме', () => {
  it('стек ровно такой, как утвердил владелец', () => {
    expect(STACK).toEqual([
      ['frontend', ['react', 'typescript', 'next.js', 'css']],
      ['backend', ['node.js', 'postgres', 'rest api']],
      ['telegram', ['bot api', 'webapp sdk']],
      ['ops', ['linux', 'nginx', 'git']],
    ])
  })

  it('PDF по локали из «Документов»; язык файла не заявляется: версию выбирает кабинет', () => {
    expect(resumePdf('ru')).toEqual({ href: '/files/resume-ru.pdf', file: 'resume-ru.pdf' })
    expect(resumePdf('en')).toEqual({ href: '/files/resume-en.pdf', file: 'resume-en.pdf' })
    expect(resumeModule).not.toHaveProperty('RESUME_PDF')
  })

  it('вокруг планеты летает ровно утверждённый стек', () => {
    expect(ORBIT.flatMap((o) => o.items)).toHaveLength(STACK.flatMap(([, items]) => items).length)
    expect(ORBIT.map((o) => o.radius)).toEqual([0.56, 0.88, 1])
  })

  it('образования нет, пока нет данных', () => {
    for (const m of [ru, en]) {
      expect(m.resume).not.toHaveProperty('edu')
      expect(m.resume).not.toHaveProperty('sEdu')
    }
  })
})

describe('политика без хранения заявок', () => {
  const text = (m: typeof ru) => JSON.stringify(m.docs.policy.sections)

  it('говорит, что сайт не получает введённое в форму', () => {
    expect(text(ru)).toContain('не сохраняет')
    expect(text(en)).toContain('does not store or receive')
  })

  it('описывает, что запоминается в браузере', () => {
    expect(text(ru)).toContain('закрыли окно о cookie')
    expect(text(en)).toContain('closed the cookie notice')
  })
})

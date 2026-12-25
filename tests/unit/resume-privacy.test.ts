import { describe, expect, it } from 'vitest'
import * as resumeModule from '@/content/resume'
import { ORBIT, resumePdf, STACK } from '@/content/resume'
import ru from '../../messages/ru.json'

describe('резюме', () => {
  it('стек ровно такой, как утвердил владелец', () => {
    expect(STACK).toEqual([
      ['frontend', ['react', 'typescript', 'next.js', 'css']],
      ['backend', ['node.js', 'postgres', 'rest api']],
      ['telegram', ['bot api', 'webapp sdk']],
      ['ops', ['linux', 'nginx', 'git']],
    ])
  })

  it('PDF из «Документов»: файл выбирает кабинет', () => {
    expect(resumePdf('ru')).toEqual({ href: '/files/resume-ru.pdf', file: 'resume-ru.pdf' })
    expect(resumeModule).not.toHaveProperty('RESUME_PDF')
  })

  it('вокруг планеты летает ровно утверждённый стек', () => {
    expect(ORBIT.flatMap((o) => o.items)).toHaveLength(STACK.flatMap(([, items]) => items).length)
    expect(ORBIT.map((o) => o.radius)).toEqual([0.56, 0.88, 1])
  })

  it('образования нет, пока нет данных', () => {
    expect(ru.resume).not.toHaveProperty('edu')
    expect(ru.resume).not.toHaveProperty('sEdu')
  })
})

describe('политика без хранения заявок', () => {
  const text = JSON.stringify(ru.docs.policy.sections)

  it('говорит, что сайт не получает введённое в форму', () => {
    expect(text).toContain('не сохраняет')
  })

  it('описывает, что запоминается в браузере', () => {
    expect(text).toContain('закрыли окно о cookie')
  })
})

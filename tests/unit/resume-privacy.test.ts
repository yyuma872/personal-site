import { describe, expect, it } from 'vitest'
import * as resumeModule from '@/content/resume'
import { resumePdf, STACK } from '@/content/resume'
import { PRIVACY_SECTION_COUNT } from '@/content/privacy'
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

  it('в сообщениях нет строки про макет и стек не дублируется', () => {
    for (const m of [ru, en]) {
      expect(m.resume).not.toHaveProperty('noFile')
      expect(m.resume).not.toHaveProperty('stack')
      expect(m.resume.fileMeta).toBe('PDF')
      expect(m.resume.fileNote).toBe('')
    }
  })
})

describe('политика', () => {
  it('число разделов одинаково в ru и en', () => {
    expect(ru.privacy.sections).toHaveLength(PRIVACY_SECTION_COUNT)
    expect(en.privacy.sections).toHaveLength(PRIVACY_SECTION_COUNT)
  })

  it('описывает факты реализации: cookie нет, тема в localStorage под ключом theme', () => {
    const text = (m: typeof ru) => JSON.stringify(m.privacy.sections)
    expect(text(ru)).toContain('theme')
    expect(text(en)).toContain('theme')
    expect(text(ru)).toMatch(/cookie.{0,40}не ставит|не использует cookie|cookie нет/i)
    expect(text(ru)).not.toContain('Выбранные язык и тема')
    expect(text(en)).not.toContain('language and theme')
  })

  it('черновик остаётся', () => {
    expect(ru.privacy.draft).toMatch(/Черновик/)
    expect(en.privacy.draft).toMatch(/Draft/)
  })
})

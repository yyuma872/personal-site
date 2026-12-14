// Данные резюме, одинаковые для всех локалей. Тексты опыта, образования и сертификатов лежат в messages (resume.*).

// Стек утверждён владельцем: менять только по его слову.
export const STACK = [
  ['frontend', ['react', 'typescript', 'next.js', 'css']],
  ['backend', ['node.js', 'postgres', 'rest api']],
  ['telegram', ['bot api', 'webapp sdk']],
  ['ops', ['linux', 'nginx', 'git']],
] as const

// PDF отдаёт /files/resume-{locale}.pdf из «Документов» кабинета по пометке «на сайте» (задача 6 этапа 2b).
// Для en без английской версии сервер отдаёт русскую; подпись языка — в messages (resume.fileMeta).
export const resumePdf = (locale: string) => ({ href: `/files/resume-${locale}.pdf`, file: `resume-${locale}.pdf` })
export const RESUME_PDF = { lang: 'RU' } as const

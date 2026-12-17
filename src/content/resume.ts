// Данные резюме, одинаковые для всех локалей. Тексты опыта, образования и сертификатов лежат в messages (resume.*).

// Стек утверждён владельцем: менять только по его слову.
export const STACK = [
  ['frontend', ['react', 'typescript', 'next.js', 'css']],
  ['backend', ['node.js', 'postgres', 'rest api']],
  ['telegram', ['bot api', 'webapp sdk']],
  ['ops', ['linux', 'nginx', 'git']],
] as const

// PDF отдаёт /files/resume-{locale}.pdf из «Документов» кабинета по пометке «на сайте» (задача 6 этапа 2b).
// Какую версию отдать (для en без своей отдаётся русская), решает кабинет; на странице язык файла не заявляется.
export const resumePdf = (locale: string) => ({ href: `/files/resume-${locale}.pdf`, file: `resume-${locale}.pdf` })

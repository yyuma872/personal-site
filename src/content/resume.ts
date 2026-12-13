// Данные резюме, одинаковые для всех локалей. Тексты опыта, образования и сертификатов лежат в messages (resume.*).

// Стек утверждён владельцем: менять только по его слову.
export const STACK = [
  ['frontend', ['react', 'typescript', 'next.js', 'css']],
  ['backend', ['node.js', 'postgres', 'rest api']],
  ['telegram', ['bot api', 'webapp sdk']],
  ['ops', ['linux', 'nginx', 'git']],
] as const

// PDF один для обеих локалей, язык файла показывается рядом. Файл кладёт владелец в public/files.
// В 2b адрес придёт из «Документов» кабинета по пометке «на сайте».
export const RESUME_PDF = { href: '/files/resume-ru.pdf', file: 'resume-ru.pdf', lang: 'RU' } as const

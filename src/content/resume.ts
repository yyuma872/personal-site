// Данные резюме, одинаковые для всех локалей. Тексты опыта и сертификатов лежат в messages (resume.*).

// Стек утверждён владельцем: менять только по его слову.
export const STACK = [
  ['frontend', ['react', 'typescript', 'next.js', 'css']],
  ['backend', ['node.js', 'postgres', 'rest api']],
  ['telegram', ['bot api', 'webapp sdk']],
  ['ops', ['linux', 'nginx', 'git']],
] as const

const LABEL: Record<string, string> = { react: 'React', typescript: 'TypeScript', 'next.js': 'Next.js', css: 'CSS', 'node.js': 'Node.js', postgres: 'Postgres', 'rest api': 'REST API', 'bot api': 'Bot API', 'webapp sdk': 'WebApp SDK', linux: 'Linux', nginx: 'Nginx', git: 'Git' }
const names = (...groups: string[]) => STACK.filter(([group]) => groups.includes(group)).flatMap(([, items]) => items.map((x) => LABEL[x]))

// Орбиты вокруг планеты, от внутренней к внешней: радиус в долях и что по ней летает.
export const ORBIT = [
  { radius: 0.56, items: names('frontend') },
  { radius: 0.88, items: names('backend', 'telegram') },
  { radius: 1, items: names('ops') },
]

// PDF отдаёт /files/resume-{locale}.pdf из «Документов» кабинета по пометке «на сайте» (задача 6 этапа 2b).
// Какую версию отдать (для en без своей отдаётся русская), решает кабинет; на странице язык файла не заявляется.
export const resumePdf = (locale: string) => ({ href: `/files/resume-${locale}.pdf`, file: `resume-${locale}.pdf` })

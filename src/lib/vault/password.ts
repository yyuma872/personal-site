import { MIN_PASSWORD } from './crypto'

export const SETS = { lower: 'abcdefghijklmnopqrstuvwxyz', upper: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ', digits: '0123456789', symbols: '!#$%&*+-=?@^_~.:;' } as const
export type SetName = keyof typeof SETS

const randomByte = () => crypto.getRandomValues(new Uint8Array(1))[0]

// Равномерно 0..n-1 (n ≤ 256): байты сверх последнего целого кратного отбрасываются, иначе остаток от деления сместил бы выбор.
export function randomInt(n: number, byte: () => number = randomByte): number {
  const limit = 256 - (256 % n)
  for (;;) {
    const b = byte()
    if (b < limit) return b % n
  }
}

// Каждый выбранный набор представлен: неподходящие пароли отбрасываются целиком, остальные равновероятны.
export function generatePassword(length: number, use: Record<SetName, boolean>): string {
  const sets = (Object.keys(SETS) as SetName[]).filter((s) => use[s]).map((s) => SETS[s])
  if (!sets.length || length < sets.length) return ''
  const alphabet = sets.join('')
  for (;;) {
    const p = Array.from({ length }, () => alphabet[randomInt(alphabet.length)]).join('')
    if (sets.every((s) => [...p].some((c) => s.includes(c)))) return p
  }
}

const COMMON = /password|пароль|qwerty|йцукен|admin|letmein|welcome|iloveyou|asdf|zxcv|фыва/gi
const ROWS = ['qwertyuiop', 'asdfghjkl', 'zxcvbnm', 'йцукенгшщзхъ', 'фывапролджэ', 'ячсмитьбю']

// Знак добавляет стойкость, если он не повтор, не соседний по алфавиту или клавиатуре.
function predictable(a: string, b: string) {
  if (Math.abs(a.charCodeAt(0) - b.charCodeAt(0)) <= 1) return true
  return ROWS.some((r) => r.includes(a) && r.indexOf(b) === r.indexOf(a) + 1)
}

// P@ssw0rd → Password: замена букв похожими знаками стойкости не добавляет. Знак внутри числа не трогаем.
const LEET: Record<string, string> = { '@': 'a', '0': 'o', '1': 'i', '3': 'e', $: 's' }
const unleet = (s: string) => s.replace(/(?<=[a-z@$])[@013$](?=[a-z])/gi, (c) => LEET[c])

/** 0 короче 12 знаков, 1 угадываемый, 2 годится, 3 крепкий. Грубая оценка перебора, без словарей. */
export function passwordStrength(password: string): 0 | 1 | 2 | 3 {
  const chars = [...password]
  if (chars.length < MIN_PASSWORD) return 0
  // Фразу из обычных слов подбирают словами, а не буквами: меньше четырёх слов мало, крепко от шести.
  const words = password.trim().split(/\s+/)
  if (words.length > 1 && words.every((w) => /^\p{L}+\p{P}*$/u.test(w))) return words.length < 4 ? 1 : words.length < 6 ? 2 : 3
  let bits = 0
  const known = (price: number) => () => ((bits += price), ' ')
  // «Имя и дата» перебирают по словарю: дата, год и слово стоят столько, сколько вариантов, а не по знакам.
  const rest = unleet(password)
    .replace(COMMON, ' ')
    .replace(/(?<!\d)(\d{8}|\d{6}|\d{4})(?!\d)/g, known(12))
    .replace(/(?<!\p{L})\p{L}?(\p{Ll}{4,11}|\p{Lu}{4,11})(?!\p{L})/gu, known(16))
  const rests = [...rest.toLowerCase()]
  const useful = rests.filter((c, i) => i === 0 || !predictable(rests[i - 1], c))
  const effective = Math.min(useful.length, new Set(rests).size * 2)
  const pool = [/[a-z]/, /[A-Z]/, /\d/, /[а-яё]/, /[А-ЯЁ]/, /[^a-zA-Zа-яёА-ЯЁ\d]/].reduce((n, re, i) => n + (re.test(rest) ? [26, 26, 10, 33, 33, 20][i] : 0), 0)
  bits += effective * Math.log2(Math.max(pool, 1))
  return bits < 60 ? 1 : bits < 80 ? 2 : 3
}

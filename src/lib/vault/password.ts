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

const COMMON = /password|passw0rd|пароль|qwerty|йцукен|admin|letmein|welcome|iloveyou|asdf|zxcv|фыва/g
const ROWS = ['qwertyuiop', 'asdfghjkl', 'zxcvbnm', 'йцукенгшщзхъ', 'фывапролджэ', 'ячсмитьбю']

// Знак добавляет стойкость, если он не повтор, не соседний по алфавиту или клавиатуре.
function predictable(a: string, b: string) {
  if (Math.abs(a.charCodeAt(0) - b.charCodeAt(0)) <= 1) return true
  return ROWS.some((r) => r.includes(a) && r.indexOf(b) === r.indexOf(a) + 1)
}

/** 0 короче 12 знаков, 1 угадываемый, 2 годится, 3 крепкий. Грубая оценка перебора, без словарей. */
export function passwordStrength(password: string): 0 | 1 | 2 | 3 {
  const chars = [...password]
  if (chars.length < MIN_PASSWORD) return 0
  // Фразу из обычных слов подбирают словами, а не буквами: меньше четырёх слов мало, крепко от шести.
  const words = password.trim().split(/\s+/)
  const phrase = words.length > 1 && words.every((w) => /^\p{L}+$/u.test(w))
  if (phrase && words.length < 4) return 1
  const rest = [...password.toLowerCase().replace(COMMON, '•')]
  const useful = rest.filter((c, i) => i === 0 || !predictable(rest[i - 1], c))
  const effective = Math.min(useful.length, new Set(rest).size * 2)
  const pool = [/[a-z]/, /[A-Z]/, /\d/, /[а-яё]/, /[А-ЯЁ]/, /[^a-zA-Zа-яёА-ЯЁ\d]/].reduce((n, re, i) => n + (re.test(password) ? [26, 26, 10, 33, 33, 20][i] : 0), 0)
  const bits = effective * Math.log2(pool)
  return bits < 45 ? 1 : bits < 80 || (phrase && words.length < 6) ? 2 : 3
}

// Разбор блоков BlockNote: текст для полнотекстового поиска и ссылки на страницы. Чистые функции: без доступа к БД и окружению.
import { linkedPageId } from '../lib/kb'

type Node = { type?: unknown; text?: unknown; content?: unknown; children?: unknown }

const isNode = (v: unknown): v is Node => typeof v === 'object' && v !== null

// Inline-узлы: { type: 'text', text } и { type: 'link', content: [inline...] }; у таблиц content = { rows }, их не обходим.
function inlineText(content: unknown): string {
  if (!Array.isArray(content)) return ''
  return content
    .map((n) => (!isNode(n) ? '' : typeof n.text === 'string' ? n.text : inlineText(n.content)))
    .join('')
}

function collect(blocks: unknown, out: string[]): void {
  if (!Array.isArray(blocks)) return
  for (const b of blocks) {
    if (!isNode(b)) continue
    const line = inlineText(b.content)
    if (line) out.push(line)
    collect(b.children, out)
  }
}

export function extractPlain(blocks: unknown): string {
  const out: string[] = []
  collect(blocks, out)
  return out.join('\n')
}

// Id страниц, на которые ведут ссылки: где угодно в блоках, включая ячейки таблиц. Без повторов, в порядке появления.
export function extractPageLinks(blocks: unknown): string[] {
  const out = new Set<string>()
  const walk = (v: unknown): void => {
    if (Array.isArray(v)) return v.forEach(walk)
    if (!isNode(v)) return
    const id = v.type === 'link' ? linkedPageId((v as { href?: unknown }).href) : null
    if (id) out.add(id)
    Object.values(v).forEach(walk)
  }
  walk(blocks)
  return [...out]
}

// Имя файла экспорта: буквы и цифры любого алфавита, остальное в «-»; пустой заголовок даёт «page».
export function fileSlug(title: string): string {
  const s = title.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '').slice(0, 80).replace(/-+$/, '')
  return s || 'page'
}

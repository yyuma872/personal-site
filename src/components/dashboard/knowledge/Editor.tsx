'use client'

// Редактор BlockNote. Стили Mantine и BlockNote импортируются здесь и больше нигде: в публичный бандл они не попадают.
import '@blocknote/mantine/style.css'
import '@/styles/kb-editor.css'
import { filterSuggestionItems } from '@blocknote/core'
import { ru } from '@blocknote/core/locales'
import { BlockNoteView, type Theme } from '@blocknote/mantine'
import { getDefaultReactSlashMenuItems, SuggestionMenuController, useCreateBlockNote } from '@blocknote/react'
import { useRouter } from 'next/navigation'
import { useMemo } from 'react'
import { DEFAULT_TITLE, useKb } from './kb-context'
import { IconDoc } from './icons'
import { atWordStart, openLink, pageLinkItems } from './page-links'
import { useNewPage } from './Tree'
import { uploadKbImage } from './upload-image'

// Названия пунктов slash-меню: как в ТЗ. Остальной словарь берётся из готовой локали ru.
const TITLES: Record<string, string> = {
  heading: 'Заголовок',
  heading_2: 'Заголовок 2',
  heading_3: 'Заголовок 3',
  paragraph: 'Текст',
  bullet_list: 'Список',
  numbered_list: 'Нумерованный список',
  check_list: 'Чек-лист',
  quote: 'Цитата',
  code_block: 'Код',
  image: 'Изображение',
}
const dictionary = {
  ...ru,
  slash_menu: Object.fromEntries(
    Object.entries(ru.slash_menu).map(([k, v]) => [k, k in TITLES ? { ...v, title: TITLES[k], aliases: [...(v.aliases ?? []), ru.slash_menu[k as keyof typeof ru.slash_menu].title.toLowerCase()] } : v]),
  ) as typeof ru.slash_menu,
}

// Тема целиком из токенов кабинета: var(--...) подставляется браузером, поэтому светлая и тёмная темы работают без перерисовки.
const theme: Theme = {
  textColor: { primary: 'var(--ink)', secondary: 'var(--ink-2)', placeholder: 'var(--ink-3)', menu: 'var(--ink)', tooltip: 'var(--ink)', hovered: 'var(--ink)', selected: 'var(--ink)', disabled: 'var(--ink-3)', muted: 'var(--ink-2)' },
  backgroundColor: { editor: 'transparent', menu: 'var(--glass-bg-strong)', tooltip: 'var(--glass-bg-strong)', hovered: 'var(--fill)', selected: 'var(--line)', disabled: 'var(--surface)', muted: 'var(--fill)' },
  border: { color: 'var(--line)', colorStrong: 'var(--line-strong)' },
  focusRing: { color: 'var(--accent-text)' },
  fontFamily: { default: 'var(--font-text), system-ui, sans-serif' },
  radius: { small: '8px', medium: '10px', large: '14px' },
  shadow: { default: 'var(--shadow-glass)', subtle: 'var(--shadow-1)' },
  accent: { color: 'var(--accent-text)' },
  error: { color: 'var(--danger)', background: 'var(--fill)' },
  success: { color: 'var(--ink)', background: 'var(--fill)' },
  warning: { color: 'var(--ink)' },
}

export function Editor({ pageId, initial, onChange }: { pageId: string; initial: unknown[]; onChange: (blocks: unknown[]) => void }) {
  const newPage = useNewPage()
  const { nodes, renameNode } = useKb()
  const router = useRouter()
  const editor = useCreateBlockNote(
    {
      dictionary,
      // Пустой массив BlockNote не принимает: тогда стартует с одним пустым абзацем.
      initialContent: initial.length ? (initial as never) : undefined,
      uploadFile: (file) => uploadKbImage(pageId, file),
      links: { onClick: (e) => openLink(e, router.push) },
    },
    [pageId],
  )

  const items = useMemo(
    () => async (query: string) => {
      const keep = Object.values(TITLES)
      const base = getDefaultReactSlashMenuItems(editor).filter((i) => keep.includes(i.title))
      const page = {
        title: 'Страница',
        subtext: 'Вложенная страница со ссылкой',
        group: 'Базовые блоки',
        aliases: ['страница', 'page', 'подстраница'],
        icon: <IconDoc size={18} />,
        onItemClick: async () => {
          const row = await newPage(pageId, false)
          renameNode(row.id, row.title || DEFAULT_TITLE)
          const cur = editor.getTextCursorPosition().block
          editor.insertBlocks([{ type: 'paragraph', content: [{ type: 'link', href: `/dashboard/knowledge/${row.id}`, content: row.title }] }], cur, 'after')
        },
      }
      return filterSuggestionItems([...base, page], query)
    },
    [editor, newPage, pageId, renameNode],
  )

  const linkItems = useMemo(
    () => async (query: string) =>
      pageLinkItems(nodes, pageId, query, (href, title) => editor.insertInlineContent([{ type: 'link', href, content: title }, ' '])),
    [editor, nodes, pageId],
  )

  return (
    <div className="kb-editor" data-kb-editor="">
      <BlockNoteView editor={editor} theme={theme} slashMenu={false} onChange={() => onChange(editor.document)}>
        <SuggestionMenuController triggerCharacter="/" getItems={items} />
        <SuggestionMenuController triggerCharacter="[[" getItems={linkItems} />
        <SuggestionMenuController triggerCharacter="@" getItems={linkItems} shouldOpen={atWordStart} />
      </BlockNoteView>
    </div>
  )
}

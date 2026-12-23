'use client'

import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { AUDIO_ACCEPT, type Playlist, type Track } from '@/lib/music/types'
import { fmtSize } from '@/lib/documents'
import { plural } from '@/components/dashboard/knowledge/plural'
import { Cover } from '@/components/player/Cover'
import { ALL_MUSIC, mmss } from '@/components/player/engine'
import { Icon } from '@/components/player/Icon'
import { usePlayer } from '@/components/player/PlayerProvider'
import {
  addToPlaylist, createPlaylist, deletePlaylist, deleteTrack, listPlaylists, listTracks,
  removeFromPlaylist, renamePlaylist, reorderPlaylist, reorderPlaylists, updateTrack,
} from '@/server/music'
import { MusicDialog } from './MusicDialog'
import { NameForm, TrackDialog, type TrackActions } from './TrackDialog'
import { onUploaded, uploads } from './upload'

const OFFLINE = 'Нет связи с сервером. Попробуйте ещё раз.'
const NONE: never[] = []
type Result = { ok: true } | { ok: false; error: string }

export function MusicView({ playlists: initial }: { playlists: Playlist[] }) {
  const { engine, state, say } = usePlayer()
  const [playlists, setPlaylists] = useState(initial)
  const [listId, setListId] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [menu, setMenu] = useState<string | null>(null)
  const [form, setForm] = useState<'new' | 'rename' | 'delete' | null>(null)
  const [error, setError] = useState('')
  const [drop, setDrop] = useState(false)
  const file = useRef<HTMLInputElement>(null)
  const items = useSyncExternalStore(uploads.subscribe, uploads.items, () => NONE)
  const tracks = state.tracks
  const list = playlists.find((p) => p.id === listId)
  const byId = new Map(tracks.map((t) => [t.id, t]))
  const inList = list ? list.trackIds.flatMap((id) => byId.get(id) ?? []) : tracks
  const needle = query.trim().toLowerCase()
  const found = inList.filter((t) => `${t.title} ${t.artist} ${t.album}`.toLowerCase().includes(needle))
  const listName = list?.name ?? ALL_MUSIC
  const bytes = tracks.reduce((n, t) => n + t.size, 0)

  const add = (files: Iterable<File>) => uploads.add(files)

  // Свежие списки при входе в раздел: бот или другая вкладка могли добавить треки.
  useEffect(() => {
    onUploaded((t) => engine.setLibrary([t, ...engine.snapshot().tracks.filter((x) => x.id !== t.id)]))
    listTracks().then((next) => engine.setLibrary(next), () => {})
    listPlaylists().then(setPlaylists, () => {})
  }, [engine])

  // Перетаскивание файлов в любое место раздела.
  useEffect(() => {
    let depth = 0
    const files = (e: DragEvent) => !!e.dataTransfer?.types.includes('Files')
    const enter = (e: DragEvent) => {
      if (!files(e)) return
      e.preventDefault()
      depth++
      setDrop(true)
    }
    const leave = (e: DragEvent) => {
      if (files(e) && --depth <= 0) {
        depth = 0
        setDrop(false)
      }
    }
    const over = (e: DragEvent) => files(e) && e.preventDefault()
    const end = (e: DragEvent) => {
      if (!files(e)) return
      e.preventDefault()
      depth = 0
      setDrop(false)
      uploads.add(e.dataTransfer!.files)
    }
    const on = [['dragenter', enter], ['dragleave', leave], ['dragover', over], ['drop', end]] as const
    on.forEach(([type, fn]) => addEventListener(type, fn))
    return () => on.forEach(([type, fn]) => removeEventListener(type, fn))
  }, [])

  // Файл в пути не должен потеряться из-за закрытой вкладки.
  const busy = items.some((i) => i.status === 'up' || i.status === 'wait')
  useEffect(() => {
    if (!busy) return
    const warn = (e: BeforeUnloadEvent) => e.preventDefault()
    addEventListener('beforeunload', warn)
    return () => removeEventListener('beforeunload', warn)
  }, [busy])

  // Изменение на сервере: возвращает текст ошибки или пустую строку.
  async function send<T extends Result>(action: Promise<T>, apply: (ok: Extract<T, { ok: true }>) => void): Promise<string> {
    try {
      const res = await action
      if (!res.ok) return res.error
      apply(res as Extract<T, { ok: true }>)
      return ''
    } catch {
      return OFFLINE
    }
  }
  const patchList = (id: string, trackIds: (ids: string[]) => string[]) => setPlaylists((all) => all.map((p) => (p.id === id ? { ...p, trackIds: trackIds(p.trackIds) } : p)))

  const actions: TrackActions = {
    playNext(id) {
      if (!state.currentId) return void engine.play(id, found.map((t) => t.id), listName)
      engine.playNext(id)
      say('Сыграет следующим')
    },
    toPlaylist: (p, t) => send(addToPlaylist(p.id, t.id), () => (patchList(p.id, (ids) => [...ids, t.id]), say(`Добавлено в «${p.name}»`))),
    async newPlaylist(name, trackId) {
      let made: Playlist | undefined
      const problem = await send(createPlaylist(name), ({ playlist }) => {
        made = playlist
        setPlaylists((all) => [...all, playlist])
      })
      if (problem || !made) return problem
      if (!trackId) {
        setListId(made.id)
        return ''
      }
      const { id } = made
      return send(addToPlaylist(id, trackId), () => (patchList(id, (ids) => [...ids, trackId]), say(`Добавлено в «${name}»`)))
    },
    rename: (id, meta) => send(updateTrack(id, meta), ({ track }) => engine.setLibrary(engine.snapshot().tracks.map((t) => (t.id === id ? track : t)))),
    remove: (id) =>
      send(deleteTrack(id), () => {
        engine.setLibrary(engine.snapshot().tracks.filter((t) => t.id !== id))
        setPlaylists((all) => all.map((p) => ({ ...p, trackIds: p.trackIds.filter((x) => x !== id) })))
      }),
    ...(list &&
      !needle && {
        move(id, d) {
          const ids = [...list.trackIds]
          const k = ids.indexOf(id)
          const to = k + d
          if (to < 0 || to >= ids.length) return Promise.resolve('')
          ;[ids[k], ids[to]] = [ids[to], ids[k]]
          return send(reorderPlaylist(list.id, ids), () => patchList(list.id, () => ids))
        },
      }),
    ...(list && { takeOut: (id) => send(removeFromPlaylist(list.id, id), () => patchList(list.id, (ids) => ids.filter((x) => x !== id))) }),
  }

  const shift = async (d: -1 | 1) => {
    const ids = playlists.map((p) => p.id)
    const k = ids.indexOf(listId!)
    ;[ids[k], ids[k + d]] = [ids[k + d], ids[k]]
    const problem = await send(reorderPlaylists(ids), () => setPlaylists((all) => ids.map((id) => all.find((p) => p.id === id)!)))
    setError(problem)
  }
  const closeForm = () => {
    setForm(null)
    setError('')
  }
  const formRun = async (action: Promise<string>) => {
    const problem = await action
    if (problem) setError(problem)
    else closeForm()
  }

  const play = (t: Track) => engine.play(t.id, found.map((x) => x.id), listName)
  const playAll = () => {
    if (!found.length || (state.playing && state.currentId === found[0].id)) return
    play(found[0])
  }
  const mosaic = (source: Track[], offset: number) =>
    source.length ? (
      [0, 1, 2, 3].map((k) => <Cover key={k} track={source[(offset + k) % source.length]} source={engine.source} />)
    ) : (
      <span className="pl-cover mu-blank" />
    )
  const card = (id: string | null, name: string, songs: Track[], i: number) => (
    <button type="button" key={id ?? 'all'} className="mu-list" aria-pressed={id === (list?.id ?? null)} onClick={() => setListId(id)}>
      <span className="mu-mosaic">{mosaic(songs, i)}</span>
      <b className="pl-cut">{name}</b>
      <span className="pl-sub">
        {songs.length} {plural(songs.length, 'трек', 'трека', 'треков')}
      </span>
    </button>
  )
  const picker = (
    <input
      ref={file}
      type="file"
      className="sr-only"
      tabIndex={-1}
      aria-hidden="true"
      accept={`audio/*,${AUDIO_ACCEPT}`}
      multiple
      data-music-files=""
      onChange={(e) => {
        add([...(e.target.files ?? [])])
        e.target.value = ''
      }}
    />
  )
  const addButton = (
    <button type="button" className="btn btn-primary btn-sm" onClick={() => file.current?.click()}>
      <Icon name="plus" size={18} />
      Добавить музыку
    </button>
  )
  const current = menu ? byId.get(menu) : undefined

  return (
    <div className="mu">
      <header className="page-head">
        <div>
          <p className="label">{tracks.length ? `${tracks.length} ${plural(tracks.length, 'трек', 'трека', 'треков')} · ${fmtSize(bytes)}` : 'Свои файлы'}</p>
          <h1 className="page-title">
            Моя <em className="hl">музыка</em>
          </h1>
        </div>
        {!!tracks.length && <div className="tools">{addButton}</div>}
      </header>
      {picker}

      {!!items.length && (
        <section className="mu-uploads" aria-label="Загрузка">
          <ul>
            {items.map((u) => (
              <li key={u.key} data-upload={u.status}>
                <b className="pl-cut">{u.name}</b>
                <span className="pl-num">{u.status === 'done' ? 'Готово' : u.status === 'wait' ? 'В очереди' : u.status === 'up' ? `${u.pct}%` : 'Не загружено'}</span>
                <div className="up-bar" role="progressbar" aria-label={u.name} aria-valuemin={0} aria-valuemax={100} aria-valuenow={u.pct}>
                  <i style={{ transform: `scaleX(${u.pct / 100})` }} />
                </div>
                {u.status === 'error' && (
                  <div className="mu-upload-error">
                    <span className="field-error" role="alert">
                      {u.error}
                    </span>
                    <button type="button" className="btn btn-secondary btn-sm" onClick={() => uploads.retry(u.key)}>
                      Повторить
                    </button>
                    <button type="button" className="btn btn-secondary btn-sm" onClick={() => uploads.drop(u.key)}>
                      Убрать
                    </button>
                  </div>
                )}
              </li>
            ))}
          </ul>
          {items.some((i) => i.status === 'done') && (
            <button type="button" className="text-btn" onClick={uploads.clear}>
              Очистить готовые
            </button>
          )}
        </section>
      )}

      {!tracks.length ? (
        // Пока файлы идут, вместо пустого экрана только полосы загрузки.
        busy ? null : (
        <div className="mu-empty" data-music-empty="">
          <div className="mu-empty-wave" aria-hidden="true">
            <svg viewBox="0 0 320 60" preserveAspectRatio="none">
              <path d="M0 30Q10 30 20 30T40 30Q50 12 62 30T86 30Q98 2 112 30T140 30Q152 14 164 30T188 30H320" />
            </svg>
          </div>
          <h2>Здесь будет ваша музыка</h2>
          <p>Добавьте свои файлы: mp3, m4a, flac, wav, ogg или aac, до 100 МБ каждый. Их можно перетащить прямо сюда.</p>
          {addButton}
        </div>
        )
      ) : (
        <>
          <div className="mu-lists">
            {card(null, ALL_MUSIC, tracks, 0)}
            {playlists.map((p, i) => card(p.id, p.name, p.trackIds.flatMap((id) => byId.get(id) ?? []), i + 1))}
            <button type="button" className="mu-list mu-new" onClick={() => setForm('new')}>
              <span className="mu-mosaic">
                <Icon name="plus" size={28} />
              </span>
              <b className="pl-cut">Новый плейлист</b>
            </button>
          </div>
          {list && (
            <div className="mu-list-tools" role="group" aria-label={`Плейлист «${list.name}»`}>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => setForm('rename')}>
                Переименовать
              </button>
              <button type="button" className="btn btn-secondary btn-sm" disabled={playlists[0].id === list.id} onClick={() => shift(-1)}>
                Левее
              </button>
              <button type="button" className="btn btn-secondary btn-sm" disabled={playlists.at(-1)!.id === list.id} onClick={() => shift(1)}>
                Правее
              </button>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => setForm('delete')}>
                Удалить плейлист
              </button>
              {error && !form && <span className="field-error" role="alert">{error}</span>}
            </div>
          )}
          <div className="mu-bar">
            <input className="input" type="search" placeholder="Поиск" aria-label="Поиск" value={query} onChange={(e) => setQuery(e.target.value)} />
            <button type="button" className="btn btn-secondary btn-sm" disabled={!found.length} onClick={playAll}>
              <Icon name="play" size={18} />
              Слушать
            </button>
          </div>
          {found.length ? (
            <ul className="mu-rows">
              {found.map((t) => (
                <li key={t.id} className={`mu-row${t.id === state.currentId ? ' on' : ''}${state.playing ? ' playing' : ''}`} data-track={t.title} onClick={() => play(t)}>
                  <span className="mu-art">
                    <Cover track={t} source={engine.source} />
                    <span className="mu-eq" aria-hidden="true">
                      <i />
                      <i />
                      <i />
                    </span>
                  </span>
                  <button type="button" className="mu-name" aria-label={`Играть: ${t.title}`} aria-current={t.id === state.currentId || undefined}>
                    <b className="pl-cut">{t.title}</b>
                    <span className="pl-sub pl-cut">{t.artist || 'Неизвестный исполнитель'}</span>
                  </button>
                  <span className="pl-sub pl-cut mu-album">{t.album}</span>
                  <span className="pl-num">{mmss(t.duration)}</span>
                  <button type="button" className="mu-ic mu-next" aria-label={`Играть следующим: ${t.title}`} title="Играть следующим" onClick={(e) => (e.stopPropagation(), actions.playNext(t.id))}>
                    <Icon name="add" size={20} />
                  </button>
                  <button type="button" className="mu-ic" aria-label={`Действия: ${t.title}`} aria-haspopup="dialog" onClick={(e) => (e.stopPropagation(), setMenu(t.id))}>
                    <Icon name="more" size={20} />
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="pl-empty">{needle ? 'Ничего не нашлось. Проверьте запрос.' : 'В этом плейлисте пока пусто. Добавьте треки через меню «⋯» во «Всей музыке».'}</p>
          )}
        </>
      )}

      {current && <TrackDialog key={current.id} track={current} playlists={playlists} actions={actions} onClose={() => setMenu(null)} />}
      {form === 'new' && (
        <MusicDialog title="Новый плейлист" onClose={closeForm}>
          <NameForm label="Название" submit="Создать" onSubmit={(name) => formRun(actions.newPlaylist(name))} />
          {error && <p className="field-error" role="alert">{error}</p>}
        </MusicDialog>
      )}
      {form === 'rename' && list && (
        <MusicDialog title="Переименовать плейлист" onClose={closeForm}>
          <NameForm
            label="Название"
            submit="Сохранить"
            value={list.name}
            onSubmit={(name) => formRun(send(renamePlaylist(list.id, name), () => setPlaylists((all) => all.map((p) => (p.id === list.id ? { ...p, name } : p)))))}
          />
          {error && <p className="field-error" role="alert">{error}</p>}
        </MusicDialog>
      )}
      {form === 'delete' && list && (
        <MusicDialog title="Удалить плейлист?" onClose={closeForm}>
          <p className="small">«{list.name}» удалится. Треки останутся в библиотеке.</p>
          <button
            type="button"
            className="btn btn-sm mu-danger"
            onClick={() =>
              formRun(
                send(deletePlaylist(list.id), () => {
                  setPlaylists((all) => all.filter((p) => p.id !== list.id))
                  setListId(null)
                }),
              )
            }
          >
            Удалить плейлист
          </button>
          {error && <p className="field-error" role="alert">{error}</p>}
        </MusicDialog>
      )}
      {drop && <div className="mu-drop">Отпустите, чтобы добавить</div>}
    </div>
  )
}

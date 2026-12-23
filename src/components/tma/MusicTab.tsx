'use client'
import { useState } from 'react'
import type { Playlist } from '@/lib/music/types'
import { Cover } from '@/components/player/Cover'
import { ALL_MUSIC } from '@/components/player/engine'
import { Icon } from '@/components/player/Icon'
import { usePlayer } from '@/components/player/PlayerProvider'

type Props = { playlists: Playlist[]; loaded: boolean; error: string | null }

// Вкладка «Музыка»: список, поиск, плейлисты только для чтения. Плеер тот же, что в кабинете.
export function MusicTab({ playlists, loaded, error }: Props) {
  const { engine, state, send, sending, sendNote } = usePlayer()
  const [listId, setListId] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const tracks = state.tracks
  const list = playlists.find((p) => p.id === listId)
  const byId = new Map(tracks.map((t) => [t.id, t]))
  const inList = list ? list.trackIds.flatMap((id) => byId.get(id) ?? []) : tracks
  const needle = query.trim().toLowerCase()
  const found = inList.filter((t) => `${t.title} ${t.artist} ${t.album}`.toLowerCase().includes(needle))
  const chip = (id: string | null, name: string) => (
    <button type="button" key={id ?? 'all'} className="chip" aria-pressed={id === (list?.id ?? null)} onClick={() => setListId(id)}>
      {name}
    </button>
  )

  return (
    <div className="panel">
      <h1 className="tg-h1">
        Моя <span className="hl">музыка</span>
      </h1>
      {error && (
        <p className="alert" role="alert">
          {error}
        </p>
      )}
      {!loaded ? (
        !error && (
          <p className="intro" role="status">
            Загружаю список…
          </p>
        )
      ) : !tracks.length ? (
        <p className="intro" data-music-empty="">
          Здесь будет ваша музыка. Пришлите боту аудиофайл до 20 МБ или добавьте файлы в кабинете.
        </p>
      ) : (
        <>
          <p className="intro">Самолётик пришлёт песню в чат. {sendNote}.</p>
          <input className="tm-search" type="search" placeholder="Найти трек" aria-label="Найти трек" value={query} onChange={(e) => setQuery(e.target.value)} />
          {!!playlists.length && (
            <div className="tm-lists" role="group" aria-label="Плейлисты">
              {chip(null, ALL_MUSIC)}
              {playlists.map((p) => chip(p.id, p.name))}
            </div>
          )}
          {found.length ? (
            <ul className="tm-rows">
              {found.map((t) => (
                <li key={t.id} className={`tm-row${t.id === state.currentId ? ' on' : ''}`}>
                  <button
                    type="button"
                    className="tm-play"
                    aria-label={`Играть: ${t.title}`}
                    aria-current={t.id === state.currentId || undefined}
                    onClick={() => engine.play(t.id, found.map((x) => x.id), list?.name ?? ALL_MUSIC)}
                  >
                    <Cover track={t} source={engine.source} />
                    <span>
                      <b className="pl-cut">{t.title}</b>
                      <span className="pl-cut meta">{t.artist || 'Неизвестный исполнитель'}</span>
                    </span>
                  </button>
                  {send && (
                    <button type="button" className="tm-send" aria-label={`Отправить в чат: ${t.title}`} disabled={sending} onClick={() => send(t.id)}>
                      <Icon name="send" size={20} />
                    </button>
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <p className="intro">{needle ? 'Ничего не нашлось. Проверьте запрос.' : 'В этом плейлисте пока пусто.'}</p>
          )}
        </>
      )}
    </div>
  )
}

'use client'

import { useState } from 'react'
import { MAX_PLAYLIST_NAME, MAX_TEXT, type Playlist, type Track } from '@/lib/music/types'
import { usePlayer } from '@/components/player/PlayerProvider'
import { MusicDialog } from './MusicDialog'

export type TrackActions = {
  playNext: (id: string) => void
  toPlaylist: (playlist: Playlist, track: Track) => Promise<string>
  newPlaylist: (name: string, trackId?: string) => Promise<string>
  rename: (id: string, meta: { title: string; artist: string; album: string }) => Promise<string>
  remove: (id: string) => Promise<string>
  /** Только внутри открытого плейлиста. */
  move?: (id: string, d: -1 | 1) => Promise<string>
  takeOut?: (id: string) => Promise<string>
}

type View = 'menu' | 'lists' | 'edit' | 'delete'

// Меню трека. Действия возвращают текст ошибки или пустую строку.
export function TrackDialog({ track, playlists, actions, onClose }: { track: Track; playlists: Playlist[]; actions: TrackActions; onClose: () => void }) {
  const [view, setView] = useState<View>('menu')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const { send } = usePlayer()
  const run = async (action: () => Promise<string>) => {
    setBusy(true)
    const problem = await action()
    setBusy(false)
    if (problem) setError(problem)
    else onClose()
  }
  const item = (label: string, onClick: () => void) => (
    <button type="button" className="mu-item" disabled={busy} onClick={onClick}>
      {label}
    </button>
  )
  return (
    <MusicDialog title={view === 'edit' ? 'Изменить трек' : view === 'lists' ? 'В плейлист' : view === 'delete' ? 'Удалить трек?' : track.title} onClose={onClose}>
      {view === 'menu' && (
        <div className="mu-items">
          {item('Играть следующим', () => (actions.playNext(track.id), onClose()))}
          {item('В плейлист', () => setView('lists'))}
          {send && item('Отправить в чат', () => (send(track.id), onClose()))}
          {actions.move && item('Выше в плейлисте', () => run(() => actions.move!(track.id, -1)))}
          {actions.move && item('Ниже в плейлисте', () => run(() => actions.move!(track.id, 1)))}
          {actions.takeOut && item('Убрать из плейлиста', () => run(() => actions.takeOut!(track.id)))}
          {item('Изменить', () => setView('edit'))}
          {item('Удалить', () => setView('delete'))}
        </div>
      )}
      {view === 'lists' && (
        <>
          <div className="mu-items">
            {playlists.map((p) => (
              <button type="button" key={p.id} className="mu-item" disabled={busy || p.trackIds.includes(track.id)} onClick={() => run(() => actions.toPlaylist(p, track))}>
                {p.name}
                {p.trackIds.includes(track.id) && <span className="pl-sub">уже здесь</span>}
              </button>
            ))}
          </div>
          <NameForm label="Новый плейлист" submit="Создать и добавить" busy={busy} onSubmit={(name) => run(() => actions.newPlaylist(name, track.id))} />
        </>
      )}
      {view === 'edit' && (
        <form
          className="mu-form"
          onSubmit={(e) => {
            e.preventDefault()
            const data = new FormData(e.currentTarget)
            const text = (name: string) => String(data.get(name) ?? '').trim()
            run(() => actions.rename(track.id, { title: text('title'), artist: text('artist'), album: text('album') }))
          }}
        >
          {(
            [
              ['title', 'Название', track.title],
              ['artist', 'Исполнитель', track.artist],
              ['album', 'Альбом', track.album],
            ] as const
          ).map(([name, label, value]) => (
            <label key={name} className="field">
              <span className="f-label">{label}</span>
              <input className="input" name={name} defaultValue={value} maxLength={MAX_TEXT} required={name === 'title'} />
            </label>
          ))}
          <button type="submit" className="btn btn-primary btn-sm" disabled={busy}>
            Сохранить
          </button>
        </form>
      )}
      {view === 'delete' && (
        <>
          <p className="small">«{track.title}» удалится из библиотеки и всех плейлистов. Файл тоже сотрётся, вернуть его будет нельзя.</p>
          <button type="button" className="btn btn-sm mu-danger" disabled={busy} onClick={() => run(() => actions.remove(track.id))}>
            Удалить навсегда
          </button>
        </>
      )}
      {error && (
        <p className="field-error" role="alert">
          {error}
        </p>
      )}
    </MusicDialog>
  )
}

export function NameForm({ label, submit, value = '', busy, onSubmit }: { label: string; submit: string; value?: string; busy?: boolean; onSubmit: (name: string) => void }) {
  return (
    <form
      className="mu-form"
      onSubmit={(e) => {
        e.preventDefault()
        const name = String(new FormData(e.currentTarget).get('name') ?? '').trim()
        if (name) onSubmit(name)
      }}
    >
      <label className="field">
        <span className="f-label">{label}</span>
        <input className="input" name="name" defaultValue={value} maxLength={MAX_PLAYLIST_NAME} required autoComplete="off" />
      </label>
      <button type="submit" className="btn btn-primary btn-sm" disabled={busy}>
        {submit}
      </button>
    </form>
  )
}

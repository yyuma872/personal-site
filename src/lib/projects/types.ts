// Общее для сервера и интерфейса проектов. Без zod: схемы лежат в серверных файлах (CSP кабинета).
import { TAG_COLORS } from '../kb'

export const PROJECT_STATUSES = ['idea', 'active', 'paused', 'done'] as const
export type ProjectStatus = (typeof PROJECT_STATUSES)[number]
export const PROJECT_STATUS_LABELS: Record<ProjectStatus, string> = { idea: 'Идея', active: 'В работе', paused: 'На паузе', done: 'Готов' }

export const STAGE_STATUSES = ['todo', 'doing', 'done'] as const
export type StageStatus = (typeof STAGE_STATUSES)[number]
export const STAGE_STATUS_LABELS: Record<StageStatus, string> = { todo: 'Впереди', doing: 'Делаю', done: 'Сделано' }

// Тот же набор, что у тегов базы знаний.
export const PROJECT_COLORS = TAG_COLORS
export type ProjectColor = (typeof PROJECT_COLORS)[number]

export const PROJECT_NAME_MAX = 120
export const PROJECT_DESCRIPTION_MAX = 2000
export const STAGE_TITLE_MAX = 200

// owner/name; части «.» и «..» увели бы путь запроса в другое место API.
export function isRepo(repo: string): boolean {
  return /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repo) && repo.length <= 140 && repo.split('/').every((p) => p !== '.' && p !== '..')
}
export const repoUrl = (repo: string) => `https://github.com/${repo}`

// Данные старше часа интерфейс обновляет сам при открытии.
export const STALE_MS = 60 * 60_000
export const isStale = (syncedAt: Date | null | undefined, now: Date = new Date()) => !syncedAt || now.getTime() - syncedAt.getTime() > STALE_MS

export type Project = {
  id: string
  name: string
  description: string
  status: ProjectStatus
  repo: string | null
  color: ProjectColor
  /** YYYY-MM-DD */
  startedAt: string | null
  dueAt: string | null
  position: number
  createdAt: Date
  updatedAt: Date
}
export type Stage = { id: string; projectId: string; title: string; status: StageStatus; position: number; doneAt: Date | null }
export type Commit = {
  sha: string
  author: string
  login: string | null
  message: string
  committedAt: Date
  additions: number | null
  deletions: number | null
  url: string
}
/** syncedAt: время последней попытки; error = null значит, что она удалась. */
export type SyncState = { syncedAt: Date; error: string | null; defaultBranch: string | null; openIssues: number | null; openPulls: number | null }

export type ProjectListItem = Project & {
  stagesDone: number
  stagesTotal: number
  /** Этап в работе, иначе первый не начатый. */
  currentStage: string | null
  lastCommit: Commit | null
  /** Коммиты по дням Алматы за 30 дней, последний элемент — сегодня. */
  activity: number[]
  sync: SyncState | null
}
export type ProjectDetails = { project: Project; stages: Stage[]; sync: SyncState | null; commits: Commit[] }

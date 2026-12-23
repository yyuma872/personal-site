'use server'

import { and, asc, desc, eq, gte, lt, sql } from 'drizzle-orm'
import type { PgUpdateSetSource } from 'drizzle-orm/pg-core'
import { z } from 'zod'
import { buildReport, daysBetween, heatmap, MAX_PERIOD_DAYS, PERIOD_DAYS, periodRange, previousFrom, reportLines, type Period, type Report } from '@/lib/projects/report'
import {
  isRepo, PROJECT_COLORS, PROJECT_DESCRIPTION_MAX, PROJECT_NAME_MAX, PROJECT_STATUSES, STAGE_STATUSES, STAGE_TITLE_MAX,
  type Commit, type Project, type ProjectDetails, type ProjectListItem, type Stage, type SyncState,
} from '@/lib/projects/types'
import { getDb } from './db/client'
import { pages, projectCommits, projects, projectStages, projectSync } from './db/schema'
import { requireOwner } from './guard'
import { extractPlain } from './kb-text'
import { syncRepo, type SyncResult } from './projects-sync'

// Server actions проектов. Каждая начинается с requireOwner и проверяет вход через zod.
// Ошибки ввода возвращаются значением: текст исключения Next в production прячет.
const RECENT_COMMITS = 30
const ACTIVITY_DAYS = 30
const DAY_MS = 86_400_000

type Fail = { ok: false; error: string }
const fail = (error: string): Fail => ({ ok: false, error })
const NO_PROJECT = 'Проект не найден.'
const NO_STAGE = 'Этап не найден.'
const BAD_ORDER = 'Список изменился, обновите страницу.'

const uuid = z.uuid()
const date = z.iso.date().nullable()
const projectInput = z
  .object({
    name: z.string().trim().min(1, 'Укажите название.').max(PROJECT_NAME_MAX, `Название длиннее ${PROJECT_NAME_MAX} символов.`),
    description: z.string().trim().max(PROJECT_DESCRIPTION_MAX, `Описание длиннее ${PROJECT_DESCRIPTION_MAX} символов.`),
    status: z.enum(PROJECT_STATUSES, 'Неизвестный статус.'),
    repo: z
      .string()
      .trim()
      .nullable()
      .transform((v) => v || null)
      .refine((v) => v === null || isRepo(v), 'Репозиторий в виде owner/name, без адреса сайта.'),
    color: z.enum(PROJECT_COLORS, 'Неизвестный цвет.'),
    startedAt: date,
    dueAt: date,
  })
  .refine((p) => !p.startedAt || !p.dueAt || p.startedAt <= p.dueAt, 'Срок раньше начала.')
const stageInput = z.object({ title: z.string().trim().min(1).max(STAGE_TITLE_MAX) })
const BAD_STAGE = `Название этапа: от 1 до ${STAGE_TITLE_MAX} символов.`
const BAD_PERIOD = `Нужен период: 7, 30, 90 дней или свой, не длиннее ${MAX_PERIOD_DAYS} дней.`
const periodInput = z.union([
  z.object({ days: z.literal(PERIOD_DAYS) }),
  z
    .object({ from: z.iso.date(), to: z.iso.date() })
    .refine((p) => p.from >= '2000-01-01' && p.from <= p.to && daysBetween(p.from, p.to) <= MAX_PERIOD_DAYS),
])

// Сообщения по полям свои; у типа (не строка, нет поля) общее.
const inputError = (e: z.ZodError) => fail(e.issues.find((i) => /[а-я]/i.test(i.message))?.message ?? 'Неверные данные.')

const stagesOf = (projectId: string): Promise<Stage[]> =>
  getDb().select().from(projectStages).where(eq(projectStages.projectId, projectId)).orderBy(asc(projectStages.position), asc(projectStages.id))
const syncState = ({ syncedAt, error, defaultBranch, openIssues, openPulls }: typeof projectSync.$inferSelect): SyncState => ({
  syncedAt, error, defaultBranch, openIssues, openPulls,
})
const commitCols = {
  sha: projectCommits.sha,
  author: projectCommits.author,
  login: projectCommits.login,
  message: projectCommits.message,
  committedAt: projectCommits.committedAt,
  additions: projectCommits.additions,
  deletions: projectCommits.deletions,
  url: projectCommits.url,
}

// ----- Проекты -----

export async function listProjects(): Promise<ProjectListItem[]> {
  await requireOwner()
  const db = getDb()
  const now = new Date()
  const [list, stages, sync, last, recent] = await Promise.all([
    db.select().from(projects).orderBy(asc(projects.position), asc(projects.createdAt)),
    db.select().from(projectStages).orderBy(asc(projectStages.position), asc(projectStages.id)),
    db.select().from(projectSync),
    db
      .selectDistinctOn([projectCommits.projectId], { projectId: projectCommits.projectId, ...commitCols })
      .from(projectCommits)
      .orderBy(projectCommits.projectId, desc(projectCommits.committedAt), projectCommits.sha),
    db
      .select({ projectId: projectCommits.projectId, committedAt: projectCommits.committedAt })
      .from(projectCommits)
      .where(gte(projectCommits.committedAt, new Date(now.getTime() - (ACTIVITY_DAYS + 1) * DAY_MS))),
  ])
  return list.map((p) => {
    const own = stages.filter((s) => s.projectId === p.id)
    const state = sync.find((s) => s.projectId === p.id)
    const { projectId, ...commit } = last.find((c) => c.projectId === p.id) ?? { projectId: null }
    return {
      ...(p as Project),
      stagesDone: own.filter((s) => s.status === 'done').length,
      stagesTotal: own.length,
      currentStage: (own.find((s) => s.status === 'doing') ?? own.find((s) => s.status === 'todo'))?.title ?? null,
      lastCommit: projectId ? (commit as Commit) : null,
      activity: heatmap(recent.filter((c) => c.projectId === p.id), now, ACTIVITY_DAYS).counts,
      sync: state ? syncState(state) : null,
    }
  })
}

/** null: проекта нет (или id не uuid). commits — последние 30. */
export async function getProject(id: unknown): Promise<ProjectDetails | null> {
  await requireOwner()
  const parsed = uuid.safeParse(id)
  if (!parsed.success) return null
  const db = getDb()
  const [project] = await db.select().from(projects).where(eq(projects.id, parsed.data))
  if (!project) return null
  const [stages, [state], commits] = await Promise.all([
    stagesOf(project.id),
    db.select().from(projectSync).where(eq(projectSync.projectId, project.id)),
    db.select(commitCols).from(projectCommits).where(eq(projectCommits.projectId, project.id)).orderBy(desc(projectCommits.committedAt)).limit(RECENT_COMMITS),
  ])
  return { project: project as Project, stages, sync: state ? syncState(state) : null, commits }
}

export async function createProject(input: unknown): Promise<{ ok: true; project: Project } | Fail> {
  await requireOwner()
  const parsed = projectInput.safeParse(input)
  if (!parsed.success) return inputError(parsed.error)
  const [row] = await getDb()
    .insert(projects)
    .values({ ...parsed.data, position: sql`(select coalesce(max(${projects.position}) + 1, 0) from ${projects})` })
    .returning()
  return { ok: true, project: row as Project }
}

export async function updateProject(id: unknown, input: unknown): Promise<{ ok: true; project: Project } | Fail> {
  await requireOwner()
  const key = uuid.safeParse(id)
  if (!key.success) return fail(NO_PROJECT)
  const parsed = projectInput.safeParse(input)
  if (!parsed.success) return inputError(parsed.error)
  return getDb().transaction(async (tx) => {
    const [old] = await tx.select({ repo: projects.repo }).from(projects).where(eq(projects.id, key.data)).for('update')
    if (!old) return fail(NO_PROJECT)
    const [row] = await tx.update(projects).set(parsed.data).where(eq(projects.id, key.data)).returning()
    // Другой репозиторий — другая история.
    if (old.repo !== parsed.data.repo) {
      await tx.delete(projectCommits).where(eq(projectCommits.projectId, key.data))
      await tx.delete(projectSync).where(eq(projectSync.projectId, key.data))
    }
    return { ok: true as const, project: row as Project }
  })
}

export async function deleteProject(id: unknown): Promise<void> {
  await requireOwner()
  await getDb().delete(projects).where(eq(projects.id, uuid.parse(id)))
}

// Ровно те же id, что есть сейчас, каждый один раз.
function sameSet(ids: string[], current: { id: string }[]) {
  const set = new Set(ids)
  return set.size === ids.length && ids.length === current.length && current.every((c) => set.has(c.id))
}
const orderInput = z.array(uuid).max(1000)

export async function reorderProjects(ids: unknown): Promise<{ ok: true } | Fail> {
  await requireOwner()
  const parsed = orderInput.safeParse(ids)
  if (!parsed.success) return fail(BAD_ORDER)
  return getDb().transaction(async (tx) => {
    const current = await tx.select({ id: projects.id }).from(projects).for('update')
    if (!sameSet(parsed.data, current)) return fail(BAD_ORDER)
    // updatedAt прежний: перестановка не правка.
    for (const [position, id] of parsed.data.entries()) {
      await tx.update(projects).set({ position, updatedAt: sql`${projects.updatedAt}` }).where(eq(projects.id, id))
    }
    return { ok: true as const }
  })
}

// ----- Этапы -----

export async function addStage(projectId: unknown, input: unknown): Promise<{ ok: true; stage: Stage } | Fail> {
  await requireOwner()
  const key = uuid.safeParse(projectId)
  if (!key.success) return fail(NO_PROJECT)
  const parsed = stageInput.safeParse(input)
  if (!parsed.success) return fail(BAD_STAGE)
  const db = getDb()
  const [project] = await db.select({ id: projects.id }).from(projects).where(eq(projects.id, key.data))
  if (!project) return fail(NO_PROJECT)
  const [stage] = await db
    .insert(projectStages)
    .values({
      projectId: key.data,
      title: parsed.data.title,
      position: sql`(select coalesce(max(${projectStages.position}) + 1, 0) from ${projectStages} where ${projectStages.projectId} = ${key.data})`,
    })
    .returning()
  return { ok: true, stage }
}

async function patchStage(id: unknown, set: PgUpdateSetSource<typeof projectStages>) {
  const key = uuid.safeParse(id)
  if (!key.success) return fail(NO_STAGE)
  const [stage] = await getDb().update(projectStages).set(set).where(eq(projectStages.id, key.data)).returning()
  return stage ? { ok: true as const, stage } : fail(NO_STAGE)
}

export async function updateStage(id: unknown, input: unknown): Promise<{ ok: true; stage: Stage } | Fail> {
  await requireOwner()
  const parsed = stageInput.safeParse(input)
  if (!parsed.success) return fail(BAD_STAGE)
  return patchStage(id, { title: parsed.data.title })
}

export async function setStageStatus(id: unknown, status: unknown): Promise<{ ok: true; stage: Stage } | Fail> {
  await requireOwner()
  const parsed = z.enum(STAGE_STATUSES).safeParse(status)
  if (!parsed.success) return fail('Неизвестный статус этапа.')
  // Повторное «сделано» сохраняет первую дату.
  return patchStage(id, { status: parsed.data, doneAt: parsed.data === 'done' ? sql`coalesce(${projectStages.doneAt}, now())` : null })
}

export async function deleteStage(id: unknown): Promise<void> {
  await requireOwner()
  await getDb().delete(projectStages).where(eq(projectStages.id, uuid.parse(id)))
}

export async function reorderStages(projectId: unknown, ids: unknown): Promise<{ ok: true } | Fail> {
  await requireOwner()
  const key = uuid.safeParse(projectId)
  const parsed = orderInput.safeParse(ids)
  if (!key.success || !parsed.success) return fail(BAD_ORDER)
  return getDb().transaction(async (tx) => {
    const current = await tx.select({ id: projectStages.id }).from(projectStages).where(eq(projectStages.projectId, key.data)).for('update')
    if (!sameSet(parsed.data, current)) return fail(BAD_ORDER)
    for (const [position, id] of parsed.data.entries()) await tx.update(projectStages).set({ position }).where(eq(projectStages.id, id))
    return { ok: true as const }
  })
}

// ----- Синхронизация и отчёт -----

export async function syncProject(id: unknown): Promise<SyncResult> {
  await requireOwner()
  const key = uuid.safeParse(id)
  return key.success ? syncRepo(key.data) : fail(NO_PROJECT)
}

// Коммиты за дни from..to по Алматы с запасом на часовой пояс: точные границы режет отчёт.
const commitsBetween = (projectId: string, from: string, to: string) =>
  getDb()
    .select(commitCols)
    .from(projectCommits)
    .where(
      and(
        eq(projectCommits.projectId, projectId),
        gte(projectCommits.committedAt, new Date(Date.parse(from) - 2 * DAY_MS)),
        lt(projectCommits.committedAt, new Date(Date.parse(to) + 3 * DAY_MS)),
      ),
    )

async function loadReport(id: unknown, period: unknown) {
  const key = uuid.safeParse(id)
  if (!key.success) return fail(NO_PROJECT)
  const parsed = periodInput.safeParse(period)
  if (!parsed.success) return fail(BAD_PERIOD)
  const [project] = await getDb().select({ name: projects.name }).from(projects).where(eq(projects.id, key.data))
  if (!project) return fail(NO_PROJECT)
  const now = new Date()
  const { from, to } = periodRange(parsed.data as Period, now)
  const [commits, stages] = await Promise.all([commitsBetween(key.data, previousFrom(from, to), to), stagesOf(key.data)])
  return { ok: true as const, id: key.data, now, name: project.name, report: buildReport({ commits, stages, period: parsed.data as Period, now }) }
}

/** heatmap — 365 дней по сегодня, от выбранного периода не зависит. */
export async function getProjectReport(
  id: unknown,
  period: unknown,
): Promise<{ ok: true; name: string; report: Report; heatmap: { days: string[]; counts: number[] } } | Fail> {
  await requireOwner()
  const r = await loadReport(id, period)
  if (!r.ok) return r
  const year = await getDb()
    .select({ committedAt: projectCommits.committedAt })
    .from(projectCommits)
    .where(and(eq(projectCommits.projectId, r.id), gte(projectCommits.committedAt, new Date(r.now.getTime() - 367 * DAY_MS))))
  return { ok: true, name: r.name, report: r.report, heatmap: heatmap(year, r.now) }
}

const BLOCK = { h1: ['heading', { level: 1 }], h2: ['heading', { level: 2 }], item: ['bulletListItem', {}], text: ['paragraph', {}] } as const

// Страница в корне базы знаний; блоки в формате BlockNote, как пишет бот во «Входящие».
export async function saveProjectReport(id: unknown, period: unknown): Promise<{ ok: true; pageId: string } | Fail> {
  await requireOwner()
  const r = await loadReport(id, period)
  if (!r.ok) return r
  const content = reportLines(r.name, r.report).map((line) => ({
    id: crypto.randomUUID(),
    type: BLOCK[line.kind][0],
    props: BLOCK[line.kind][1],
    content: [{ type: 'text', text: line.text, styles: {} }],
    children: [],
  }))
  const ru = (day: string) => day.split('-').reverse().join('.')
  const [page] = await getDb()
    .insert(pages)
    .values({
      parentId: null,
      title: `Отчёт: ${r.name}, ${ru(r.report.from)} — ${ru(r.report.to)}`.slice(0, 200),
      content,
      plain: extractPlain(content),
      position: sql`(select coalesce(max(${pages.position}) + 1, 0) from ${pages} where ${pages.parentId} is null)`,
    })
    .returning({ id: pages.id })
  return { ok: true, pageId: page.id }
}

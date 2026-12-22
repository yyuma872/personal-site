import 'server-only'
import { z } from 'zod'
import { CLICKS_TZ } from '@/lib/dashboard/clicks'
import { isRepo, repoUrl } from '@/lib/projects/types'

// Клиент GitHub REST (только чтение). Хост фиксирован, токен уходит только на него и не попадает в ошибки.
// https://docs.github.com/en/rest/commits/commits , /repos/repos , /pulls/pulls
const API = 'https://api.github.com'
const API_VERSION = '2026-03-10'
const TIMEOUT_MS = 10_000
export const MAX_PAGES = 10
const MAX_MESSAGE = 500

/** Текст ошибки показывается владельцу: только свои формулировки, без текстов исключений и заголовков. */
export class GithubError extends Error {}

type Opts = { token?: string }

const bad = () => new GithubError('GitHub прислал непонятный ответ.')
const timeFmt = new Intl.DateTimeFormat('ru-RU', { timeZone: CLICKS_TZ, hour: '2-digit', minute: '2-digit' })

function statusError(res: Response): GithubError {
  if (res.status === 401) return new GithubError('GitHub не принял токен: проверьте GITHUB_TOKEN.')
  if (res.status === 404) return new GithubError('Репозиторий не найден. Для закрытого нужен GITHUB_TOKEN с доступом на чтение.')
  if (res.status === 403 || res.status === 429) {
    // https://docs.github.com/en/rest/using-the-rest-api/rate-limits-for-the-rest-api
    const empty = res.headers.get('x-ratelimit-remaining') === '0'
    if (res.status === 429 || empty || res.headers.has('retry-after')) {
      const reset = empty ? Number(res.headers.get('x-ratelimit-reset')) : 0
      return new GithubError(`Лимит запросов GitHub исчерпан, повторите ${reset ? `после ${timeFmt.format(reset * 1000)}` : 'позже'}.`)
    }
    return new GithubError('GitHub отказал в доступе: проверьте права токена.')
  }
  return new GithubError(`GitHub ответил ошибкой ${res.status}.`)
}

async function get(path: string, { token, etag }: Opts & { etag?: string | null }): Promise<Response> {
  const headers: Record<string, string> = {
    accept: 'application/vnd.github+json',
    'x-github-api-version': API_VERSION,
    'user-agent': 'personal-site',
    ...(token && { authorization: `Bearer ${token}` }),
    ...(etag && { 'if-none-match': etag }),
  }
  let url = new URL(path, API)
  // Переименованный репозиторий отвечает 301 на другой путь того же хоста. Чужой хост не получит ни запрос, ни токен.
  for (let hop = 0; hop < 3; hop++) {
    let res: Response
    try {
      res = await fetch(url.href, { headers, redirect: 'manual', cache: 'no-store', signal: AbortSignal.timeout(TIMEOUT_MS) })
    } catch {
      throw new GithubError('Не удалось связаться с GitHub.')
    }
    if (![301, 302, 307, 308].includes(res.status)) return res
    const location = res.headers.get('location')
    url = new URL(location ?? '', url)
    if (!location || url.origin !== API) break
  }
  throw new GithubError('GitHub перенаправил запрос не туда.')
}

async function parse<T>(res: Response, schema: z.ZodType<T>): Promise<T> {
  if (!res.ok) throw statusError(res)
  let body: unknown
  try {
    body = await res.json()
  } catch {
    throw bad()
  }
  const r = schema.safeParse(body)
  if (!r.success) throw bad()
  return r.data
}

function repoPath(repo: string): string {
  if (!isRepo(repo)) throw new GithubError('Неверное имя репозитория, нужно owner/name.')
  return `/repos/${repo}`
}

const sha = z.string().regex(/^[0-9a-f]{40,64}$/)
const repoShape = z.object({ default_branch: z.string().max(300), open_issues_count: z.number().int().min(0) })
const commitShape = z.object({
  sha,
  commit: z.object({
    message: z.string(),
    author: z.object({ name: z.string().nullish() }).nullish(),
    committer: z.object({ date: z.iso.datetime({ offset: true }) }),
  }),
  author: z.object({ login: z.string().optional() }).nullish(),
})
const statsShape = z.object({ stats: z.object({ additions: z.number().int().min(0), deletions: z.number().int().min(0) }).optional() })

// Postgres не хранит \0 в text; режем по символам, а не по половинам пар UTF-16.
const clean = (s: string, max: number) => Array.from(s.replaceAll('\u0000', '')).slice(0, max).join('')

export async function fetchRepoInfo(repo: string, opts: Opts) {
  const base = repoPath(repo)
  const info = await parse(await get(base, opts), repoShape)
  // По одному PR на страницу: номер последней страницы из Link равен числу открытых PR.
  const res = await get(`${base}/pulls?state=open&per_page=1`, opts)
  const list = await parse(res, z.array(z.unknown()))
  const last = /[?&]page=(\d+)[^<>]*>;\s*rel="last"/.exec(res.headers.get('link') ?? '')?.[1]
  const openPulls = last ? Number(last) : list.length
  return { defaultBranch: clean(info.default_branch, 300), openIssues: Math.max(0, info.open_issues_count - openPulls), openPulls }
}

export type FetchedCommit = { sha: string; author: string; login: string | null; message: string; committedAt: Date; url: string }

// Коммиты ветки по умолчанию, новые первыми, не больше MAX_PAGES страниц по 100. ETag относится к первой странице.
export async function fetchCommits(
  repo: string,
  { since, etag, ...opts }: Opts & { since?: Date | null; etag?: string | null },
): Promise<{ notModified: true } | { notModified: false; commits: FetchedCommit[]; etag: string | null }> {
  const base = repoPath(repo)
  const query = new URLSearchParams({ per_page: '100', ...(since && { since: since.toISOString().replace(/\.\d+Z$/, 'Z') }) })
  const commits: FetchedCommit[] = []
  let newEtag: string | null = null
  for (let page = 1; page <= MAX_PAGES; page++) {
    query.set('page', String(page))
    const res = await get(`${base}/commits?${query}`, { ...opts, etag: page === 1 ? etag : null })
    if (page === 1 && res.status === 304) return { notModified: true }
    if (page === 1 && res.status === 409) return { notModified: false, commits: [], etag: null } // репозиторий без коммитов
    const items = await parse(res, z.array(commitShape))
    if (page === 1) newEtag = res.headers.get('etag')
    for (const c of items) {
      commits.push({
        sha: c.sha,
        author: clean(c.commit.author?.name ?? '', 200),
        login: c.author?.login ? clean(c.author.login, 100) : null,
        message: clean(c.commit.message, MAX_MESSAGE),
        committedAt: new Date(c.commit.committer.date),
        url: `${repoUrl(repo)}/commit/${c.sha}`,
      })
    }
    if (!res.headers.get('link')?.includes('rel="next"')) break
  }
  return { notModified: false, commits, etag: newEtag }
}

export async function fetchCommitStats(repo: string, commit: string, opts: Opts): Promise<{ additions: number; deletions: number } | null> {
  const base = repoPath(repo)
  if (!sha.safeParse(commit).success) throw bad()
  const { stats } = await parse(await get(`${base}/commits/${commit}`, opts), statsShape)
  return stats ? { additions: stats.additions, deletions: stats.deletions } : null
}

import { afterEach, describe, expect, it, vi } from 'vitest'
import { fetchCommits, fetchCommitStats, fetchRepoInfo, GithubError } from '@/server/github'

// Сеть подменена: к api.github.com тесты не ходят. Формат ответов — по docs.github.com/en/rest.
const fetchMock = vi.fn<(url: string, init: RequestInit) => Promise<Response>>()
vi.stubGlobal('fetch', fetchMock)
afterEach(() => fetchMock.mockReset())

const TOKEN = 'ghp_secretTokenValue123'
const json = (body: unknown, init: ResponseInit = {}) => new Response(JSON.stringify(body), init)
const sha = (n: number) => n.toString(16).padStart(40, '0')
const apiCommit = (n: number, message = `feat: ${n}`, login: string | null = 'octo') => ({
  sha: sha(n),
  commit: { message, author: { name: 'Octo Cat', date: '2026-01-01T00:00:00Z' }, committer: { name: 'x', date: '2026-12-01T10:00:00Z' } },
  author: login ? { login } : null,
  html_url: 'https://evil.example/x',
})
const headersOf = (i: number) => new Headers(fetchMock.mock.calls[i][1].headers)
const urlOf = (i: number) => new URL(fetchMock.mock.calls[i][0])

describe('запросы', () => {
  it('идут на api.github.com с Accept, версией API, токеном и без авто-редиректов', async () => {
    fetchMock.mockResolvedValue(json([]))
    await fetchCommits('o/r', { token: TOKEN })
    expect(urlOf(0).origin + urlOf(0).pathname).toBe('https://api.github.com/repos/o/r/commits')
    expect(urlOf(0).searchParams.get('per_page')).toBe('100')
    expect(headersOf(0).get('accept')).toBe('application/vnd.github+json')
    expect(headersOf(0).get('x-github-api-version')).toBe('2026-03-10')
    expect(headersOf(0).get('authorization')).toBe(`Bearer ${TOKEN}`)
    expect(headersOf(0).get('user-agent')).toBeTruthy()
    expect(fetchMock.mock.calls[0][1].redirect).toBe('manual')
    expect(fetchMock.mock.calls[0][1].signal).toBeInstanceOf(AbortSignal)
  })

  it('без токена заголовка Authorization нет', async () => {
    fetchMock.mockResolvedValue(json([]))
    await fetchCommits('o/r', {})
    expect(headersOf(0).has('authorization')).toBe(false)
  })

  it('неверный repo и sha отклоняются до запроса', async () => {
    for (const repo of ['../x', 'a/..', 'a/b/c', 'a/b?x', 'x']) await expect(fetchCommits(repo, {})).rejects.toBeInstanceOf(GithubError)
    await expect(fetchCommitStats('o/r', '../../user', {})).rejects.toBeInstanceOf(GithubError)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('редирект внутри api.github.com проходит, на другой хост — нет', async () => {
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 301, headers: { location: 'https://api.github.com/repositories/1/commits' } }))
    fetchMock.mockResolvedValueOnce(json([apiCommit(1)]))
    const r = await fetchCommits('o/r', { token: TOKEN })
    expect(r).toMatchObject({ notModified: false, commits: [{ sha: sha(1) }] })
    for (const location of ['https://evil.example/x', 'http://api.github.com/x', '//evil.example/x', 'https://api.github.com.evil.example/x']) {
      fetchMock.mockReset()
      fetchMock.mockResolvedValue(new Response(null, { status: 302, headers: { location } }))
      await expect(fetchCommits('o/r', { token: TOKEN }), location).rejects.toBeInstanceOf(GithubError)
      expect(fetchMock).toHaveBeenCalledTimes(1)
    }
  })
})

describe('fetchCommits', () => {
  it('разбирает коммит: автор, логин, дата коммиттера, ссылка собирается из repo, сообщение до 500 символов', async () => {
    fetchMock.mockResolvedValue(json([apiCommit(1, '😀'.repeat(600)), apiCommit(2, 'a\u0000b', null)]))
    const r = await fetchCommits('o/r', {})
    if (r.notModified) throw new Error('304')
    expect(r.commits[0]).toEqual({
      sha: sha(1),
      author: 'Octo Cat',
      login: 'octo',
      message: '😀'.repeat(500),
      committedAt: new Date('2026-12-01T10:00:00Z'),
      url: `https://github.com/o/r/commit/${sha(1)}`,
    })
    expect(r.commits[1]).toMatchObject({ login: null, message: 'ab' })
  })

  it('листает страницы по Link и останавливается на 10', async () => {
    fetchMock.mockImplementation(async (url) =>
      json([apiCommit(Number(new URL(url).searchParams.get('page')))], { headers: { link: '<https://api.github.com/x?page=99>; rel="next"' } }),
    )
    const r = await fetchCommits('o/r', {})
    expect(fetchMock).toHaveBeenCalledTimes(10)
    expect(!r.notModified && r.commits).toHaveLength(10)
  })

  it('since и ETag: If-None-Match только на первой странице, 304 даёт notModified', async () => {
    fetchMock.mockResolvedValueOnce(json([apiCommit(1)], { headers: { etag: 'W/"abc"', link: '<u>; rel="next"' } }))
    fetchMock.mockResolvedValueOnce(json([apiCommit(2)], { headers: { etag: 'W/"page2"' } }))
    const since = new Date('2026-11-30T10:00:00.123Z')
    const r = await fetchCommits('o/r', { since, etag: 'W/"old"' })
    expect(urlOf(0).searchParams.get('since')).toBe('2026-11-30T10:00:00Z')
    expect(headersOf(0).get('if-none-match')).toBe('W/"old"')
    expect(headersOf(1).has('if-none-match')).toBe(false)
    expect(r).toMatchObject({ etag: 'W/"abc"' })
    fetchMock.mockReset()
    fetchMock.mockResolvedValue(new Response(null, { status: 304 }))
    expect(await fetchCommits('o/r', { etag: 'W/"abc"' })).toEqual({ notModified: true })
  })

  it('пустой репозиторий (409) — ноль коммитов', async () => {
    fetchMock.mockResolvedValue(json({ message: 'Git Repository is empty.' }, { status: 409 }))
    expect(await fetchCommits('o/r', {})).toEqual({ notModified: false, commits: [], etag: null })
  })
})

describe('fetchRepoInfo и fetchCommitStats', () => {
  it('open_issues_count включает PR: задачи = разность; число PR берётся из rel="last"', async () => {
    fetchMock.mockResolvedValueOnce(json({ default_branch: 'main', open_issues_count: 10 }))
    fetchMock.mockResolvedValueOnce(
      json([{}], { headers: { link: '<https://api.github.com/x?per_page=1&page=2>; rel="next", <https://api.github.com/x?per_page=1&page=4>; rel="last"' } }),
    )
    expect(await fetchRepoInfo('o/r', {})).toEqual({ defaultBranch: 'main', openIssues: 6, openPulls: 4 })
    expect(urlOf(1).pathname).toBe('/repos/o/r/pulls')
    fetchMock.mockReset()
    fetchMock.mockResolvedValueOnce(json({ default_branch: 'main', open_issues_count: 0 }))
    fetchMock.mockResolvedValueOnce(json([]))
    expect(await fetchRepoInfo('o/r', {})).toMatchObject({ openIssues: 0, openPulls: 0 })
  })

  it('строки коммита из stats; нет stats — null', async () => {
    fetchMock.mockResolvedValueOnce(json({ stats: { additions: 7, deletions: 3, total: 10 } }))
    expect(await fetchCommitStats('o/r', sha(1), {})).toEqual({ additions: 7, deletions: 3 })
    fetchMock.mockResolvedValueOnce(json({}))
    expect(await fetchCommitStats('o/r', sha(1), {})).toBeNull()
  })
})

describe('ошибки превращаются в русский текст без токена', () => {
  const fail = async (res: Response | Error) => {
    if (res instanceof Error) fetchMock.mockRejectedValue(res)
    else fetchMock.mockResolvedValue(res)
    const e = await fetchCommits('o/r', { token: TOKEN }).then(
      () => null,
      (x: unknown) => x,
    )
    expect(e).toBeInstanceOf(GithubError)
    const text = `${(e as Error).message} ${(e as Error).stack} ${String((e as Error).cause ?? '')}`
    expect(text).not.toContain(TOKEN)
    return (e as Error).message
  }

  it('401, 404, 403 с лимитом и без, 429, 500, сеть, тайм-аут, не JSON', async () => {
    expect(await fail(json({}, { status: 401 }))).toMatch(/GITHUB_TOKEN/)
    expect(await fail(json({}, { status: 404 }))).toMatch(/не найден/)
    // 1 800 000 000 = 2027-01-15 08:00 UTC = 13:00 в Алматы.
    expect(await fail(json({}, { status: 403, headers: { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': '1800000000' } }))).toBe(
      'Лимит запросов GitHub исчерпан, повторите после 13:00.',
    )
    expect(await fail(json({}, { status: 403, headers: { 'retry-after': '60' } }))).toMatch(/Лимит/)
    expect(await fail(json({}, { status: 429 }))).toMatch(/Лимит/)
    expect(await fail(json({}, { status: 403, headers: { 'x-ratelimit-remaining': '42' } }))).toMatch(/доступ/i)
    expect(await fail(json({}, { status: 500 }))).toMatch(/500/)
    expect(await fail(new TypeError(`fetch failed ${TOKEN}`))).toMatch(/связаться/)
    expect(await fail(new DOMException('timeout', 'TimeoutError'))).toMatch(/связаться/)
    expect(await fail(new Response('<html>'))).toMatch(/непонятный/i)
    expect(await fail(json({ not: 'array' }))).toMatch(/непонятный/i)
  })
})

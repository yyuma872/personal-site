import { DeleteObjectCommand, GetObjectCommand, ListObjectsV2Command, PutObjectCommand } from '@aws-sdk/client-s3'
import { describe, expect, it, vi } from 'vitest'
import { createS3Storage } from '@/server/storage/s3'

// Свой мок send: сеть не используется, проверяем команды и их параметры.
function mockClient(reply: (cmd: unknown) => unknown = () => ({})) {
  const send = vi.fn(async (cmd: unknown) => reply(cmd))
  return { send }
}

const BODY = Buffer.from([9, 8, 7, 0, 255])

describe('s3-хранилище', () => {
  it('ping только читает: ListObjectsV2 на один ключ', async () => {
    const client = mockClient()
    await createS3Storage({ client, bucket: 'docs' }).ping()
    expect(client.send).toHaveBeenCalledOnce()
    const cmd = client.send.mock.calls[0][0] as ListObjectsV2Command
    expect(cmd).toBeInstanceOf(ListObjectsV2Command)
    expect(cmd.input).toEqual({ Bucket: 'docs', MaxKeys: 1 })
  })

  it('list отправляет ListObjectsV2Command с префиксом и проходит все страницы', async () => {
    const pages = [
      { Contents: [{ Key: 'public/works/w1/a.webp' }], IsTruncated: true, NextContinuationToken: 't1' },
      { Contents: [{ Key: 'public/works/w1/b.webp' }], IsTruncated: false },
    ]
    const client = mockClient(() => pages.shift())
    const keys = await createS3Storage({ client, bucket: 'docs' }).list('public/works/w1/')
    expect(keys).toEqual(['public/works/w1/a.webp', 'public/works/w1/b.webp'])
    const [first, second] = client.send.mock.calls.map((c) => c[0] as ListObjectsV2Command)
    expect(first).toBeInstanceOf(ListObjectsV2Command)
    expect(first.input).toEqual({ Bucket: 'docs', Prefix: 'public/works/w1/', ContinuationToken: undefined })
    expect(second.input.ContinuationToken).toBe('t1')
  })

  it('put отправляет PutObjectCommand с бакетом, ключом, телом и типом', async () => {
    const client = mockClient()
    await createS3Storage({ client, bucket: 'docs' }).put('documents/a', BODY, 'application/octet-stream')
    expect(client.send).toHaveBeenCalledOnce()
    const cmd = client.send.mock.calls[0][0]
    expect(cmd).toBeInstanceOf(PutObjectCommand)
    expect((cmd as PutObjectCommand).input).toEqual({
      Bucket: 'docs',
      Key: 'documents/a',
      Body: BODY,
      ContentType: 'application/octet-stream',
    })
  })

  it('get отправляет GetObjectCommand и возвращает Buffer тела', async () => {
    const client = mockClient(() => ({ Body: { transformToByteArray: async () => new Uint8Array(BODY) } }))
    const got = await createS3Storage({ client, bucket: 'docs' }).get('documents/a')
    const cmd = client.send.mock.calls[0][0]
    expect(cmd).toBeInstanceOf(GetObjectCommand)
    expect((cmd as GetObjectCommand).input).toEqual({ Bucket: 'docs', Key: 'documents/a' })
    expect(Buffer.isBuffer(got)).toBe(true)
    expect(got.equals(BODY)).toBe(true)
  })

  it('get без тела в ответе падает', async () => {
    const client = mockClient(() => ({}))
    await expect(createS3Storage({ client, bucket: 'docs' }).get('documents/a')).rejects.toThrow()
  })

  it('ошибка клиента пробрасывается', async () => {
    const client = mockClient(() => {
      throw Object.assign(new Error('NoSuchKey'), { name: 'NoSuchKey' })
    })
    await expect(createS3Storage({ client, bucket: 'docs' }).get('documents/a')).rejects.toThrow('NoSuchKey')
  })

  it('delete отправляет DeleteObjectCommand', async () => {
    const client = mockClient()
    await createS3Storage({ client, bucket: 'docs' }).delete('documents/a')
    const cmd = client.send.mock.calls[0][0]
    expect(cmd).toBeInstanceOf(DeleteObjectCommand)
    expect((cmd as DeleteObjectCommand).input).toEqual({ Bucket: 'docs', Key: 'documents/a' })
  })

  it('недопустимый ключ отклоняется без запроса к хранилищу', async () => {
    const client = mockClient()
    const s = createS3Storage({ client, bucket: 'docs' })
    await expect(s.put('../a', BODY, 'text/plain')).rejects.toThrow(/ключ/)
    await expect(s.get('/a')).rejects.toThrow(/ключ/)
    await expect(s.delete('a//b')).rejects.toThrow(/ключ/)
    expect(client.send).not.toHaveBeenCalled()
  })
})

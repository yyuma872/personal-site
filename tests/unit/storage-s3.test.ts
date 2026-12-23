import { DeleteObjectCommand, GetObjectCommand, HeadObjectCommand, ListObjectsV2Command, PutObjectCommand, S3Client } from '@aws-sdk/client-s3'
import { describe, expect, it, vi } from 'vitest'
import { s3ClientConfig } from '@/server/storage'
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

describe('s3-хранилище: большие файлы', () => {
  // Настоящий клиент: подпись считается локально, сеть не нужна.
  const signer = () =>
    createS3Storage({
      client: new S3Client(
        s3ClientConfig({
          STORAGE_DRIVER: 's3', S3_ENDPOINT: 'https://acc.r2.test', S3_REGION: 'auto', S3_BUCKET: 'docs',
          S3_ACCESS_KEY_ID: 'AKTEST', S3_SECRET_ACCESS_KEY: 'sk-test',
        } as Parameters<typeof s3ClientConfig>[0]),
      ),
      bucket: 'docs',
    })

  it('presignPut: размер и тип в подписи, без контрольной суммы пустого тела', async () => {
    const req = await signer().presignPut('private/music/a/audio', { contentType: 'audio/mpeg', size: 1234, expires: 900 })
    const url = new URL(req!.url)
    expect(req).toMatchObject({ method: 'PUT', headers: { 'Content-Type': 'audio/mpeg' } })
    expect(url.origin + url.pathname).toBe('https://acc.r2.test/docs/private/music/a/audio')
    expect(url.searchParams.get('X-Amz-SignedHeaders')).toBe('content-length;content-type;host')
    expect(url.searchParams.get('X-Amz-Expires')).toBe('900')
    expect(req!.url.toLowerCase()).not.toContain('checksum')
    expect(req!.url).not.toContain('sk-test')
  })

  it('presignGet: срок, тип ответа и имя файла', async () => {
    const url = new URL((await signer().presignGet('private/music/a/audio', { expires: 21600, contentType: 'audio/flac', filename: 'Песня "1".flac' }))!)
    expect(url.searchParams.get('X-Amz-Expires')).toBe('21600')
    expect(url.searchParams.get('response-content-type')).toBe('audio/flac')
    expect(url.searchParams.get('response-content-disposition')).toBe("attachment; filename*=UTF-8''%D0%9F%D0%B5%D1%81%D0%BD%D1%8F%20%221%22.flac")
    expect(url.search.toLowerCase()).not.toContain('checksum')
  })

  it('head возвращает размер, отсутствующий объект null, чужая ошибка пробрасывается', async () => {
    const client = mockClient(() => ({ ContentLength: 42 }))
    expect(await createS3Storage({ client, bucket: 'docs' }).head('a')).toEqual({ size: 42 })
    expect(client.send.mock.calls[0][0]).toBeInstanceOf(HeadObjectCommand)
    const fail = (name: string, status: number) =>
      createS3Storage({
        client: mockClient(() => {
          throw Object.assign(new Error(name), { name, $metadata: { httpStatusCode: status } })
        }),
        bucket: 'docs',
      })
    expect(await fail('NotFound', 404).head('a')).toBeNull()
    await expect(fail('AccessDenied', 403).head('a')).rejects.toThrow('AccessDenied')
  })

  it('getRange просит только нужные байты', async () => {
    const client = mockClient(() => ({ Body: { transformToByteArray: async () => new Uint8Array(BODY) } }))
    await createS3Storage({ client, bucket: 'docs' }).getRange('a', 0, 15)
    expect((client.send.mock.calls[0][0] as GetObjectCommand).input).toEqual({ Bucket: 'docs', Key: 'a', Range: 'bytes=0-15' })
  })
})

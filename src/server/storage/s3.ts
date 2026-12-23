import 'server-only'
import { DeleteObjectCommand, GetObjectCommand, HeadObjectCommand, ListObjectsV2Command, PutObjectCommand, type S3Client } from '@aws-sdk/client-s3'
import { getSignedUrl } from '@aws-sdk/s3-request-presigner'
import { assertStorageKey, assertStoragePrefix, type Storage } from './types'

// Достаточно метода send: в тестах подставляется мок, сеть не нужна.
type S3Like = { send: (command: never) => Promise<unknown> }
type Sender = Pick<S3Client, 'send'> | S3Like

export function createS3Storage({ client, bucket }: { client: Sender; bucket: string }): Storage {
  const send = client.send.bind(client) as (command: unknown) => Promise<unknown>

  // Тело ответа GetObject в Buffer.
  async function read(key: string, range?: string): Promise<Buffer> {
    assertStorageKey(key)
    const res = (await send(new GetObjectCommand({ Bucket: bucket, Key: key, Range: range }))) as {
      Body?: { transformToByteArray(): Promise<Uint8Array> }
    }
    if (!res.Body) throw new Error('пустой ответ хранилища')
    const bytes = await res.Body.transformToByteArray()
    return Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  }

  return {
    driver: 's3',
    async presignPut(key, { contentType, size, expires }) {
      assertStorageKey(key)
      const command = new PutObjectCommand({ Bucket: bucket, Key: key, ContentType: contentType, ContentLength: size })
      // Без signableHeaders presigner не подписывает тип, и по адресу можно залить что угодно.
      const url = await getSignedUrl(client as S3Client, command, { expiresIn: expires, signableHeaders: new Set(['content-type', 'content-length']) })
      // Content-Length браузер ставит сам по файлу; задать его из скрипта нельзя.
      return { url, method: 'PUT', headers: { 'Content-Type': contentType } }
    },
    async presignGet(key, { expires, contentType, filename }) {
      assertStorageKey(key)
      const command = new GetObjectCommand({
        Bucket: bucket,
        Key: key,
        ResponseContentType: contentType,
        ResponseContentDisposition: filename ? `attachment; filename*=UTF-8''${encodeURIComponent(filename)}` : undefined,
      })
      return getSignedUrl(client as S3Client, command, { expiresIn: expires })
    },
    async head(key) {
      assertStorageKey(key)
      try {
        const res = (await send(new HeadObjectCommand({ Bucket: bucket, Key: key }))) as { ContentLength?: number }
        return { size: res.ContentLength ?? 0 }
      } catch (e) {
        if ((e as { $metadata?: { httpStatusCode?: number } }).$metadata?.httpStatusCode === 404) return null
        throw e
      }
    },
    async getRange(key, start, end) {
      return read(key, `bytes=${start}-${end}`)
    },
    async put(key, body, contentType) {
      assertStorageKey(key)
      await send(new PutObjectCommand({ Bucket: bucket, Key: key, Body: body, ContentType: contentType }))
    },
    async get(key) {
      return read(key)
    },
    async delete(key) {
      assertStorageKey(key)
      await send(new DeleteObjectCommand({ Bucket: bucket, Key: key }))
    },
    async ping() {
      await send(new ListObjectsV2Command({ Bucket: bucket, MaxKeys: 1 }))
    },
    async list(prefix) {
      assertStoragePrefix(prefix)
      const keys: string[] = []
      let token: string | undefined
      do {
        const res = (await send(new ListObjectsV2Command({ Bucket: bucket, Prefix: prefix, ContinuationToken: token }))) as {
          Contents?: { Key?: string }[]
          IsTruncated?: boolean
          NextContinuationToken?: string
        }
        for (const o of res.Contents ?? []) if (o.Key) keys.push(o.Key)
        token = res.IsTruncated ? res.NextContinuationToken : undefined
      } while (token)
      return keys
    },
  }
}

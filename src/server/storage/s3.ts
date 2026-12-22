import 'server-only'
import { DeleteObjectCommand, GetObjectCommand, ListObjectsV2Command, PutObjectCommand, type S3Client } from '@aws-sdk/client-s3'
import { assertStorageKey, assertStoragePrefix, type Storage } from './types'

// Достаточно метода send: в тестах подставляется мок, сеть не нужна.
type S3Like = { send: (command: never) => Promise<unknown> }
type Sender = Pick<S3Client, 'send'> | S3Like

export function createS3Storage({ client, bucket }: { client: Sender; bucket: string }): Storage {
  const send = client.send.bind(client) as (command: unknown) => Promise<unknown>

  return {
    driver: 's3',
    async put(key, body, contentType) {
      assertStorageKey(key)
      await send(new PutObjectCommand({ Bucket: bucket, Key: key, Body: body, ContentType: contentType }))
    },
    async get(key) {
      assertStorageKey(key)
      const res = (await send(new GetObjectCommand({ Bucket: bucket, Key: key }))) as {
        Body?: { transformToByteArray(): Promise<Uint8Array> }
      }
      if (!res.Body) throw new Error('пустой ответ хранилища')
      const bytes = await res.Body.transformToByteArray()
      return Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength)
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

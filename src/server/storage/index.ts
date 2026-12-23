import 'server-only'
import { S3Client, type S3ClientConfig } from '@aws-sdk/client-s3'
import { getEnv, type Env } from '@/env'
import { createFsStorage } from './fs'
import { createS3Storage } from './s3'
import type { Storage } from './types'

export { isFsStorage, type FsStorage, type SignedRequest, type Storage } from './types'

type S3Env = Extract<Env, { STORAGE_DRIVER: 's3' }>

// forcePathStyle: адрес вида endpoint/bucket/key, его понимают R2 и MinIO. Регион для R2 = auto.
export function s3ClientConfig(env: S3Env): S3ClientConfig {
  return {
    endpoint: env.S3_ENDPOINT,
    region: env.S3_REGION,
    forcePathStyle: true,
    credentials: { accessKeyId: env.S3_ACCESS_KEY_ID, secretAccessKey: env.S3_SECRET_ACCESS_KEY },
    // По умолчанию SDK подписывает в presigned PUT контрольную сумму пустого тела, и R2 отклонит настоящий файл.
    requestChecksumCalculation: 'WHEN_REQUIRED',
    responseChecksumValidation: 'WHEN_REQUIRED',
  }
}

let cached: Storage | undefined

export function getStorage(): Storage {
  if (cached) return cached
  const env = getEnv()
  cached =
    env.STORAGE_DRIVER === 's3'
      ? createS3Storage({ client: new S3Client(s3ClientConfig(env)), bucket: env.S3_BUCKET })
      : createFsStorage(env.STORAGE_FS_DIR)
  return cached
}

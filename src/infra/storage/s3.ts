import { GetObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import type { FileStorage } from '../../core/ports';

/** S3 adapter. Works with any S3 compatible store (MinIO, R2) via `endpoint`. */
export function createS3Storage(options: {
  bucket: string;
  region: string;
  endpoint?: string;
}): FileStorage {
  const client = new S3Client({
    region: options.region,
    endpoint: options.endpoint,
    forcePathStyle: Boolean(options.endpoint),
  });

  return {
    async createUploadUrl({ key, contentType, contentLength, expiresInSeconds = 300 }) {
      const command = new PutObjectCommand({
        Bucket: options.bucket,
        Key: key,
        ContentType: contentType,
        ContentLength: contentLength,
      });
      const url = await getSignedUrl(client, command, { expiresIn: expiresInSeconds });
      return {
        key,
        url,
        method: 'PUT',
        headers: { 'content-type': contentType },
        expiresAt: new Date(Date.now() + expiresInSeconds * 1000),
      };
    },
    async createDownloadUrl(key, expiresInSeconds = 300) {
      const command = new GetObjectCommand({ Bucket: options.bucket, Key: key });
      return getSignedUrl(client, command, { expiresIn: expiresInSeconds });
    },
  };
}

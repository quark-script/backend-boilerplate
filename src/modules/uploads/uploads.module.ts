import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { hasPermission } from '../../core/auth';
import { NotFoundError } from '../../core/errors';
import { type AppModule, defineEndpoint, envelope, isoDateTime } from '../../core/http';
import type { FileStorage } from '../../core/ports';

const ALLOWED_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'application/pdf'] as const;
const MAX_BYTES = 10 * 1024 * 1024;

const presignBody = z.object({
  filename: z.string().trim().min(1).max(200),
  contentType: z.enum(ALLOWED_TYPES),
  size: z.number().int().positive().max(MAX_BYTES),
});

const presignedUpload = z
  .object({
    key: z.string(),
    url: z.url(),
    method: z.literal('PUT'),
    headers: z.record(z.string(), z.string()),
    expiresAt: isoDateTime,
  })
  .meta({ id: 'PresignedUpload' });

/** Pre-signed uploads: the client sends the file straight to storage, never through the API. */
export function uploadsModule(deps: { storage: FileStorage }): AppModule {
  const ownPrefix = (userId: string) => `uploads/${userId}/`;

  return {
    name: 'uploads',
    endpoints: [
      defineEndpoint({
        method: 'post',
        path: '/uploads',
        summary: 'Create a pre-signed upload URL',
        auth: { permissions: ['upload:create'] },
        request: { body: presignBody },
        response: { status: 201, schema: envelope(presignedUpload) },
        handler: async ({ user, body }) => {
          const safeName = body.filename.replace(/[^\w.-]/g, '_');
          const upload = await deps.storage.createUploadUrl({
            key: `${ownPrefix(user.id)}${randomUUID()}-${safeName}`,
            contentType: body.contentType,
            contentLength: body.size,
          });
          return { data: upload };
        },
      }),
      defineEndpoint({
        method: 'get',
        path: '/uploads/download-url',
        summary: 'Create a pre-signed download URL for one of your files',
        auth: true,
        request: { query: z.object({ key: z.string().min(1).max(500) }) },
        response: { schema: envelope(z.object({ url: z.url() })) },
        handler: async ({ user, query }) => {
          const owns = query.key.startsWith(ownPrefix(user.id)) && !query.key.includes('..');
          if (!owns && !hasPermission(user.role, 'upload:manage-all'))
            throw new NotFoundError('File');
          return { data: { url: await deps.storage.createDownloadUrl(query.key) } };
        },
      }),
    ],
  };
}

import { z } from 'zod';
import { ROLES } from '../../core/auth';
import { type AppModule, defineEndpoint, envelope } from '../../core/http';

const meSchema = z
  .object({
    id: z.string(),
    email: z.email(),
    name: z.string(),
    role: z.enum(ROLES),
    emailVerified: z.boolean(),
  })
  .meta({ id: 'CurrentUser' });

/**
 * App side of auth. Sign-up, sign-in, sign-out, email verification, password reset and
 * admin user management are served by the auth adapter under /api/auth.
 */
export function authModule(): AppModule {
  return {
    name: 'auth',
    endpoints: [
      defineEndpoint({
        method: 'get',
        path: '/me',
        summary: 'Current user',
        tags: ['Auth'],
        auth: true,
        response: { schema: envelope(meSchema) },
        handler: async ({ user }) => ({ data: user }),
      }),
    ],
  };
}

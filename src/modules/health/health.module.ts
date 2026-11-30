import { z } from 'zod';
import { ServiceUnavailableError } from '../../core/errors';
import { type AppModule, defineEndpoint } from '../../core/http';
import type { HealthCheck } from '../../core/ports';

/** Liveness (/health) and readiness (/ready). Point load balancers and orchestrators here. */
export function healthModule(deps: { checks: Record<string, HealthCheck> }): AppModule {
  return {
    name: 'health',
    prefix: '',
    endpoints: [
      defineEndpoint({
        method: 'get',
        path: '/health',
        summary: 'Liveness probe',
        response: { schema: z.object({ status: z.literal('ok') }) },
        handler: async () => ({ status: 'ok' as const }),
      }),
      defineEndpoint({
        method: 'get',
        path: '/ready',
        summary: 'Readiness probe (checks dependencies)',
        response: {
          schema: z.object({
            status: z.literal('ok'),
            checks: z.record(z.string(), z.literal('ok')),
          }),
        },
        handler: async () => {
          const results = await Promise.allSettled(
            Object.entries(deps.checks).map(async ([name, check]) => {
              await check();
              return name;
            }),
          );
          const failed = results.filter((result) => result.status === 'rejected');
          if (failed.length) throw new ServiceUnavailableError('Dependencies are not ready');
          return {
            status: 'ok' as const,
            checks: Object.fromEntries(
              Object.keys(deps.checks).map((name) => [name, 'ok' as const]),
            ),
          };
        },
      }),
    ],
  };
}

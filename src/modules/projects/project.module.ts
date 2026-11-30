import { z } from 'zod';
import { type AppModule, defineEndpoint, envelope, idParams, paginated } from '../../core/http';
import { type AuditLog, defineJob, handleJob, type JobQueue, type Logger } from '../../core/ports';
import type { DbContext } from '../../db/context';
import { createProjectRepository } from './project.repository';
import {
  createProjectBody,
  listProjectsQuery,
  projectSchema,
  updateProjectBody,
} from './project.schema';
import { createProjectService } from './project.service';

/** Scheduled job: archive projects with no activity, every day at 03:00 UTC. */
export const archiveInactiveProjectsJob = defineJob({
  name: 'projects.archive-inactive',
  schema: z.object({ olderThanDays: z.number().int().positive().default(90) }),
  cron: '0 3 * * *',
});

export interface ProjectsModuleDeps {
  db: DbContext;
  jobs: JobQueue;
  audit: AuditLog;
  logger: Logger;
  webUrl: string;
}

export function projectsModule(deps: ProjectsModuleDeps): AppModule {
  const service = createProjectService({
    repo: createProjectRepository(deps.db),
    uow: deps.db,
    jobs: deps.jobs,
    audit: deps.audit,
    logger: deps.logger.child({ module: 'projects' }),
    webUrl: deps.webUrl,
  });

  return {
    name: 'projects',
    endpoints: [
      defineEndpoint({
        method: 'get',
        path: '/projects',
        summary: 'List projects',
        auth: { permissions: ['project:read'] },
        request: { query: listProjectsQuery },
        response: { schema: paginated(projectSchema) },
        handler: ({ user, query }) => service.list(user, query),
      }),
      defineEndpoint({
        method: 'get',
        path: '/projects/:id',
        summary: 'Get a project',
        auth: { permissions: ['project:read'] },
        request: { params: idParams },
        response: { schema: envelope(projectSchema) },
        handler: async ({ user, params }) => ({ data: await service.get(user, params.id) }),
      }),
      defineEndpoint({
        method: 'post',
        path: '/projects',
        summary: 'Create a project',
        auth: { permissions: ['project:write'] },
        request: { body: createProjectBody },
        response: { status: 201, schema: envelope(projectSchema) },
        handler: async ({ user, body }) => ({ data: await service.create(user, body) }),
      }),
      defineEndpoint({
        method: 'patch',
        path: '/projects/:id',
        summary: 'Update a project',
        auth: { permissions: ['project:write'] },
        request: { params: idParams, body: updateProjectBody },
        response: { schema: envelope(projectSchema) },
        handler: async ({ user, params, body }) => ({
          data: await service.update(user, params.id, body),
        }),
      }),
      defineEndpoint({
        method: 'delete',
        path: '/projects/:id',
        summary: 'Delete a project (admin only)',
        auth: { permissions: ['project:delete'] },
        request: { params: idParams },
        response: { description: 'Deleted' },
        handler: async ({ user, params }) => {
          await service.remove(user, params.id);
          return undefined;
        },
      }),
    ],
    jobs: [
      handleJob(archiveInactiveProjectsJob, async ({ olderThanDays }) => {
        await service.archiveInactive(olderThanDays);
      }),
    ],
  };
}

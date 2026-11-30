import { type AuthUser, hasPermission } from '../../core/auth';
import { NotFoundError } from '../../core/errors';
import { toPageMeta } from '../../core/http';
import type { AuditLog, JobQueue, Logger, UnitOfWork } from '../../core/ports';
import { sendEmailJob } from '../notifications/notifications.module';
import type { ProjectRepository } from './project.repository';
import type { CreateProjectInput, ListProjectsInput, UpdateProjectInput } from './project.schema';
import type { Project } from './project.table';

export interface ProjectServiceDeps {
  repo: ProjectRepository;
  uow: UnitOfWork;
  jobs: JobQueue;
  audit: AuditLog;
  logger: Logger;
  webUrl: string;
}

/** Business rules for projects. No HTTP, no SQL: easy to unit test with fakes. */
export function createProjectService({
  repo,
  uow,
  jobs,
  audit,
  logger,
  webUrl,
}: ProjectServiceDeps) {
  const canManageAll = (user: AuthUser) => hasPermission(user.role, 'project:manage-all');

  /** Users see their own projects; `project:manage-all` sees all. Hidden and missing look the same (404). */
  const getVisible = async (user: AuthUser, id: string): Promise<Project> => {
    const project = await repo.findById(id);
    if (!project || (!canManageAll(user) && project.ownerId !== user.id))
      throw new NotFoundError('Project');
    return project;
  };

  return {
    async list(user: AuthUser, query: ListProjectsInput) {
      const { items, total } = await repo.list({
        ...query,
        ownerId: canManageAll(user) ? undefined : user.id,
      });
      return { data: items, meta: toPageMeta(query.page, query.pageSize, total) };
    },

    get: getVisible,

    async create(user: AuthUser, input: CreateProjectInput) {
      // The project and its audit entry are saved together, or not at all.
      const project = await uow.run(async () => {
        const created = await repo.create({ ...input, ownerId: user.id });
        await audit.record({
          action: 'project.created',
          resourceType: 'project',
          resourceId: created.id,
          metadata: { name: created.name },
        });
        return created;
      });
      logger.info('Project created', { projectId: project.id });
      await jobs.add(sendEmailJob, {
        to: user.email,
        template: 'project-created',
        props: { projectName: project.name, url: `${webUrl}/projects/${project.id}` },
      });
      return project;
    },

    /** Read, check and write in one transaction. */
    update(user: AuthUser, id: string, input: UpdateProjectInput) {
      return uow.run(async () => {
        await getVisible(user, id);
        const project = await repo.update(id, input);
        if (!project) throw new NotFoundError('Project');
        await audit.record({
          action: 'project.updated',
          resourceType: 'project',
          resourceId: id,
          metadata: { fields: Object.keys(input) },
        });
        return project;
      });
    },

    remove(user: AuthUser, id: string) {
      return uow.run(async () => {
        await getVisible(user, id);
        await repo.softDelete(id);
        await audit.record({ action: 'project.deleted', resourceType: 'project', resourceId: id });
      });
    },

    async archiveInactive(olderThanDays: number) {
      const cutoff = new Date(Date.now() - olderThanDays * 24 * 60 * 60 * 1000);
      const archived = await repo.archiveInactiveSince(cutoff);
      // System action (scheduled job): no actor.
      if (archived > 0) {
        await audit.record({
          action: 'project.archived-inactive',
          resourceType: 'project',
          actorId: null,
          metadata: { archived, olderThanDays },
        });
      }
      logger.info('Archived inactive projects', { archived, olderThanDays });
      return archived;
    },
  };
}

export type ProjectService = ReturnType<typeof createProjectService>;

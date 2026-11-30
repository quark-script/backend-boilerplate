import { describe, expect, it } from 'vitest';
import type { AuthUser } from '../../core/auth';
import { NotFoundError } from '../../core/errors';
import type { Logger } from '../../core/ports';
import { createInMemoryJobs } from '../../infra/jobs/in-memory';
import type { ProjectRepository } from './project.repository';
import { createProjectService } from './project.service';
import type { Project } from './project.table';

/** Unit tests: the service runs against an in-memory fake repository. No database. */
function setup() {
  const rows: Project[] = [];
  const repo: ProjectRepository = {
    list: async ({ ownerId }) => {
      const items = rows.filter((row) => !ownerId || row.ownerId === ownerId);
      return { items, total: items.length };
    },
    findById: async (id) => rows.find((row) => row.id === id),
    create: async (values) => {
      const now = new Date();
      const row: Project = {
        id: crypto.randomUUID(),
        description: null,
        status: 'active',
        createdAt: now,
        updatedAt: now,
        deletedAt: null,
        ...values,
      };
      rows.push(row);
      return row;
    },
    update: async (id, values) => {
      const row = rows.find((item) => item.id === id);
      if (row) Object.assign(row, values);
      return row;
    },
    softDelete: async () => true,
    archiveInactiveSince: async () => 0,
  };
  const silent: Logger = { debug() {}, info() {}, warn() {}, error() {}, child: () => silent };
  const jobs = createInMemoryJobs();
  const audited: string[] = [];
  const service = createProjectService({
    repo,
    jobs: jobs.queue,
    uow: { run: (fn) => fn() },
    audit: { record: async (entry) => void audited.push(entry.action) },
    logger: silent,
    webUrl: 'https://app.test',
  });
  return { service, jobs, audited };
}

const user = (id: string, role: AuthUser['role'] = 'user'): AuthUser => ({
  id,
  role,
  email: `${id}@example.com`,
  name: id,
  emailVerified: true,
});

describe('project service', () => {
  it('creates a project for the user and queues a notification email', async () => {
    const { service, jobs, audited } = setup();
    const project = await service.create(user('alice'), { name: 'Apollo' });
    expect(project.ownerId).toBe('alice');
    expect(audited).toEqual(['project.created']);
    expect(jobs.jobs).toEqual([
      {
        name: 'email.send',
        data: {
          to: 'alice@example.com',
          template: 'project-created',
          props: { projectName: 'Apollo', url: `https://app.test/projects/${project.id}` },
        },
      },
    ]);
  });

  it("hides other users' projects (404, not 403)", async () => {
    const { service } = setup();
    const project = await service.create(user('alice'), { name: 'Apollo' });
    await expect(service.get(user('bob'), project.id)).rejects.toBeInstanceOf(NotFoundError);
    await expect(service.get(user('root', 'admin'), project.id)).resolves.toMatchObject({
      id: project.id,
    });
  });

  it('scopes lists to the owner unless admin', async () => {
    const { service } = setup();
    await service.create(user('alice'), { name: 'A' });
    await service.create(user('bob'), { name: 'B' });
    const page = { page: 1, pageSize: 20 };
    expect((await service.list(user('alice'), page)).meta.total).toBe(1);
    expect((await service.list(user('root', 'admin'), page)).meta.total).toBe(2);
  });
});

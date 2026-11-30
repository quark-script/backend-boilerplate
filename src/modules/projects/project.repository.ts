import { and, desc, eq, ilike, isNull, lt, type SQL } from 'drizzle-orm';
import type { DbContext } from '../../db/context';
import { type NewProject, type Project, projects } from './project.table';

export interface ProjectFilter {
  ownerId?: string;
  status?: Project['status'];
  search?: string;
  page: number;
  pageSize: number;
}

/** All SQL for projects lives here. Soft deleted rows are never returned. */
export function createProjectRepository(ctx: DbContext) {
  const notDeleted = isNull(projects.deletedAt);

  return {
    async list({ ownerId, status, search, page, pageSize }: ProjectFilter) {
      const conditions: (SQL | undefined)[] = [
        notDeleted,
        ownerId ? eq(projects.ownerId, ownerId) : undefined,
        status ? eq(projects.status, status) : undefined,
        search ? ilike(projects.name, `%${search.replace(/[%_\\]/g, '\\$&')}%`) : undefined,
      ];
      const where = and(...conditions);
      const items = await ctx.db
        .select()
        .from(projects)
        .where(where)
        .orderBy(desc(projects.createdAt), desc(projects.id))
        .limit(pageSize)
        .offset((page - 1) * pageSize);
      const total = await ctx.db.$count(projects, where);
      return { items, total };
    },

    async findById(id: string): Promise<Project | undefined> {
      const [row] = await ctx.db
        .select()
        .from(projects)
        .where(and(eq(projects.id, id), notDeleted));
      return row;
    },

    async create(values: NewProject): Promise<Project> {
      const [row] = await ctx.db.insert(projects).values(values).returning();
      if (!row) throw new Error('Insert returned no row');
      return row;
    },

    async update(id: string, values: Partial<NewProject>): Promise<Project | undefined> {
      const [row] = await ctx.db
        .update(projects)
        .set(values)
        .where(and(eq(projects.id, id), notDeleted))
        .returning();
      return row;
    },

    async softDelete(id: string): Promise<boolean> {
      const rows = await ctx.db
        .update(projects)
        .set({ deletedAt: new Date() })
        .where(and(eq(projects.id, id), notDeleted))
        .returning({ id: projects.id });
      return rows.length > 0;
    },

    async archiveInactiveSince(date: Date): Promise<number> {
      const rows = await ctx.db
        .update(projects)
        .set({ status: 'archived' })
        .where(and(eq(projects.status, 'active'), lt(projects.updatedAt, date), notDeleted))
        .returning({ id: projects.id });
      return rows.length;
    },
  };
}

export type ProjectRepository = ReturnType<typeof createProjectRepository>;

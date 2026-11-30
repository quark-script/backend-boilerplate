import { createInsertSchema, createSelectSchema, createUpdateSchema } from 'drizzle-zod';
import { z } from 'zod';
import { isoDateTime, paginationQuery } from '../../core/http';
import { type NewProject, projects } from './project.table';

/** Validation and response schemas derived from the table, so they never drift apart. */
const name = (schema: z.ZodString) => schema.trim().min(1).max(120);
const description = (schema: z.ZodString) => schema.trim().max(2000);

export const projectSchema = createSelectSchema(projects, {
  createdAt: isoDateTime,
  updatedAt: isoDateTime,
})
  .omit({ deletedAt: true })
  .meta({ id: 'Project' });

export const createProjectBody = createInsertSchema(projects, { name, description })
  .pick({ name: true, description: true })
  .meta({ id: 'CreateProject' });

export const updateProjectBody = createUpdateSchema(projects, { name, description })
  .pick({ name: true, description: true, status: true })
  .refine((body) => Object.keys(body).length > 0, 'Provide at least one field to update')
  .meta({ id: 'UpdateProject' });

export const listProjectsQuery = paginationQuery.extend({
  status: z.enum(projects.status.enumValues).optional(),
  search: z.string().trim().min(1).max(100).optional(),
});

export type CreateProjectInput = Pick<NewProject, 'name' | 'description'>;
export type UpdateProjectInput = Partial<Pick<NewProject, 'name' | 'description' | 'status'>>;
export type ListProjectsInput = z.infer<typeof listProjectsQuery>;

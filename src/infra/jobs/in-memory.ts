import type { JobQueue } from '../../core/ports';

export interface RecordedJob {
  name: string;
  data: unknown;
}

/** Records jobs instead of running them. Used in tests. */
export function createInMemoryJobs() {
  const jobs: RecordedJob[] = [];
  const queue: JobQueue = {
    async add(job, data) {
      jobs.push({ name: job.name, data: job.schema.parse(data) });
      return crypto.randomUUID();
    },
  };
  return { queue, jobs, clear: () => jobs.splice(0) };
}

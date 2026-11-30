export interface PasswordHasher {
  hash(plain: string): Promise<string>;
  verify(hash: string, plain: string): Promise<boolean>;
}

export interface ErrorTracker {
  capture(error: unknown, context?: Record<string, unknown>): void;
  flush(): Promise<void>;
}

/** Runs a function in one database transaction. Nested calls join the outer transaction. */
export interface UnitOfWork {
  run<T>(fn: () => Promise<T>): Promise<T>;
}

/** Readiness probe for an external dependency (database, queue, cache). */
export type HealthCheck = () => Promise<void>;

export interface AuditEntry {
  /** What happened, `resource.verb`: `project.deleted`, `auth.sign-in`, `admin.role-changed`. */
  action: string;
  resourceType: string;
  resourceId?: string | null;
  /** Defaults to the signed-in user of the current request. */
  actorId?: string | null;
  actorRole?: string | null;
  /** Extra facts (changed fields, new role). Never secrets. */
  metadata?: Record<string, unknown>;
}

/** Permanent record of who did what. Runs in the caller's transaction when there is one. */
export interface AuditLog {
  record(entry: AuditEntry): Promise<void>;
}

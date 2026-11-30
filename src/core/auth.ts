/**
 * Roles are configuration: rename or add per project (e.g. patient, clinician, receptionist).
 * - user: a normal user, works with their own data
 * - admin: the client's business admin, manages app data
 * - superadmin: the platform owner, also manages users (the /api/auth/admin routes)
 */
export const ROLES = ['user', 'admin', 'superadmin'] as const;
export type Role = (typeof ROLES)[number];

/** Permissions are `resource:action` strings. Add new ones here. */
export const PERMISSIONS = [
  'project:read',
  'project:write',
  'project:delete',
  /** Access every user's projects, not only your own. */
  'project:manage-all',
  'upload:create',
  /** Download any user's files. */
  'upload:manage-all',
  /** Read the audit log. Only superadmin by default. */
  'audit:read',
] as const;
export type Permission = (typeof PERMISSIONS)[number];

/** Role based access control. `*` grants every permission. */
export const ROLE_PERMISSIONS: Record<Role, readonly (Permission | '*')[]> = {
  user: ['project:read', 'project:write', 'upload:create'],
  admin: [
    'project:read',
    'project:write',
    'project:delete',
    'project:manage-all',
    'upload:create',
    'upload:manage-all',
  ],
  superadmin: ['*'],
};

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  role: Role;
  emailVerified: boolean;
}

export interface AuthSession {
  id: string;
  expiresAt: Date;
  user: AuthUser;
}

/** Port the HTTP layer uses to resolve the current session. */
export interface AuthService {
  getSession(headers: Headers): Promise<AuthSession | null>;
}

export function hasPermission(role: Role, permission: Permission): boolean {
  const granted = ROLE_PERMISSIONS[role] ?? [];
  return granted.includes('*') || granted.includes(permission);
}

export const toRole = (value: unknown): Role =>
  ROLES.includes(value as Role) ? (value as Role) : 'user';

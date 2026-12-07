import { z } from 'zod';
import { Role, UserStatus } from './auth.js';
import { HealthResponse } from './health.js';

// ── Users ────────────────────────────────────────────────────────────────
export const AdminUser = z.object({
  id: z.uuid(),
  email: z.string(),
  username: z.string(),
  displayName: z.string(),
  role: Role,
  status: UserStatus,
  emailVerified: z.boolean(),
  createdAt: z.iso.datetime(),
});
export type AdminUser = z.infer<typeof AdminUser>;

export const AdminUserListQuery = z.object({
  q: z.string().trim().max(100).optional(),
  role: Role.optional(),
  status: UserStatus.optional(),
  cursor: z.uuid().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(25),
});
export type AdminUserListQuery = z.infer<typeof AdminUserListQuery>;

export const AdminUserList = z.object({ items: z.array(AdminUser), nextCursor: z.string().nullable() });
export type AdminUserList = z.infer<typeof AdminUserList>;

/** Every admin change needs a reason; it goes into the audit log. */
export const AdminUserPatch = z
  .object({
    role: Role.optional(),
    status: UserStatus.optional(),
    reason: z.string().trim().min(3, 'Give a reason (it is written to the audit log)').max(500),
  })
  .refine((p) => p.role !== undefined || p.status !== undefined, { message: 'Nothing to change' });
export type AdminUserPatch = z.infer<typeof AdminUserPatch>;

// ── Categories ───────────────────────────────────────────────────────────
export const AdminCategory = z.object({
  id: z.uuid(),
  name: z.string(),
  slug: z.string(),
  sortOrder: z.number().int(),
});
export type AdminCategory = z.infer<typeof AdminCategory>;

export const AdminCategoryList = z.object({ items: z.array(AdminCategory) });
export type AdminCategoryList = z.infer<typeof AdminCategoryList>;

export const CategorySlug = z
  .string()
  .trim()
  .toLowerCase()
  .min(2)
  .max(40)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Lowercase letters, numbers and dashes');

export const CategoryCreate = z.object({
  name: z.string().trim().min(2).max(40),
  slug: CategorySlug,
  sortOrder: z.number().int().min(0).max(10_000).default(0),
});
export type CategoryCreate = z.infer<typeof CategoryCreate>;

export const CategoryUpdate = CategoryCreate.partial().refine((p) => Object.keys(p).length > 0, {
  message: 'Nothing to change',
});
export type CategoryUpdate = z.infer<typeof CategoryUpdate>;

// ── Audit log ────────────────────────────────────────────────────────────
export const AuditEntry = z.object({
  id: z.uuid(),
  admin: z.object({ id: z.uuid(), username: z.string() }),
  action: z.string(),
  entity: z.string(),
  entityId: z.string(),
  reason: z.string().nullable(),
  before: z.unknown().nullable(),
  after: z.unknown().nullable(),
  createdAt: z.iso.datetime(),
});
export type AuditEntry = z.infer<typeof AuditEntry>;

export const AuditLogQuery = z.object({
  entity: z.string().max(40).optional(),
  cursor: z.uuid().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});
export type AuditLogQuery = z.infer<typeof AuditLogQuery>;

export const AuditLogList = z.object({ items: z.array(AuditEntry), nextCursor: z.string().nullable() });
export type AuditLogList = z.infer<typeof AuditLogList>;

// ── Metrics ──────────────────────────────────────────────────────────────
export const AdminMetrics = z.object({
  users: z.object({
    total: z.number().int(),
    readers: z.number().int(),
    creators: z.number().int(),
    admins: z.number().int(),
    suspended: z.number().int(),
    newLast7Days: z.number().int(),
  }),
  categories: z.number().int(),
  health: HealthResponse,
});
export type AdminMetrics = z.infer<typeof AdminMetrics>;

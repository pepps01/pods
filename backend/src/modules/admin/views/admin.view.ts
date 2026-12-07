import {
  AdminCategory,
  AdminCategoryList,
  AdminMetrics,
  AdminUserList,
  AuditLogList,
} from '@pods/contracts';
import type { Category } from '../../categories/models/category.model';
import { toHealthView } from '../../health/views/health.view';
import type { User, UserCounts } from '../../users/models/user.model';
import { toAdminUserView } from '../../users/views/user.view';
import type { HealthReport } from '../../health/services/health.service';
import type { AuditEntry } from '../models/audit.model';

export const toAdminUserListView = (page: { items: User[]; nextCursor: string | null }): AdminUserList =>
  AdminUserList.parse({ items: page.items.map(toAdminUserView), nextCursor: page.nextCursor });

export const toAdminCategoryView = (c: Category): AdminCategory =>
  AdminCategory.parse({ id: c.id, name: c.name, slug: c.slug, sortOrder: c.sortOrder });

export const toAdminCategoryListView = (items: Category[]): AdminCategoryList =>
  AdminCategoryList.parse({ items: items.map(toAdminCategoryView) });

export const toAuditLogView = (page: { items: AuditEntry[]; nextCursor: string | null }): AuditLogList =>
  AuditLogList.parse({
    items: page.items.map((e) => ({
      id: e.id,
      admin: { id: e.adminId, username: e.adminUsername },
      action: e.action,
      entity: e.entity,
      entityId: e.entityId,
      reason: e.reason,
      before: e.before,
      after: e.after,
      createdAt: e.createdAt.toISOString(),
    })),
    nextCursor: page.nextCursor,
  });

export const toAdminMetricsView = (m: { users: UserCounts; categories: number; health: HealthReport }): AdminMetrics =>
  AdminMetrics.parse({ users: m.users, categories: m.categories, health: toHealthView(m.health) });

export interface AuditEntry {
  id: string;
  adminId: string;
  adminUsername: string;
  action: string;
  entity: string;
  entityId: string;
  reason: string | null;
  before: unknown;
  after: unknown;
  createdAt: Date;
}

export interface NewAuditEntry {
  adminId: string;
  /** e.g. `user.suspend`, `user.role_change`, `category.create` */
  action: string;
  entity: string;
  entityId: string;
  reason?: string | null;
  before?: unknown;
  after?: unknown;
}

export interface AuditFilter {
  entity?: string;
  cursor?: string;
  limit: number;
}

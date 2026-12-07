import type { Tx } from '../../../platform/db/tx';
import type { NewRefreshToken, RefreshTokenRecord } from '../models/session.model';

export const REFRESH_TOKENS_REPOSITORY = Symbol('RefreshTokensRepository');

export interface RefreshTokensRepository {
  findByHash(tokenHash: string, tx?: Tx): Promise<RefreshTokenRecord | null>;
  create(input: NewRefreshToken, tx?: Tx): Promise<RefreshTokenRecord>;
  /** Marks one token revoked. Returns false if it was already revoked (a race or a replay). */
  revoke(id: string, tx?: Tx): Promise<boolean>;
  revokeFamily(familyId: string, tx?: Tx): Promise<void>;
  revokeAllForUser(userId: string, tx?: Tx): Promise<void>;
}

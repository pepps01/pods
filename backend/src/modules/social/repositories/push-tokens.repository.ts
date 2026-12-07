import type { Tx } from '../../../platform/db/tx';
import type { PushPlatform } from '../models/push.model';

export const PUSH_TOKENS_REPOSITORY = Symbol('PushTokensRepository');

export interface PushTokensRepository {
  /** A token moves to whoever registered it last (shared or resold phones). */
  upsert(userId: string, token: string, platform: PushPlatform, now: Date, tx?: Tx): Promise<void>;
  remove(userId: string, token: string, tx?: Tx): Promise<void>;
  removeTokens(tokens: string[], tx?: Tx): Promise<void>;
  forUser(userId: string, tx?: Tx): Promise<string[]>;
}

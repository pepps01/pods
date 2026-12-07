import { AuthResponse } from '@pods/contracts';
import { toMeView } from '../../users/views/user.view';
import type { Session } from '../models/session.model';

/** Tokens go in the body only for mobile clients; web gets httpOnly cookies. */
export const toAuthView = (s: Session, includeTokens: boolean): AuthResponse =>
  AuthResponse.parse({
    user: toMeView(s.user),
    tokens: includeTokens
      ? {
          accessToken: s.accessToken,
          refreshToken: s.refreshToken,
          accessTokenExpiresAt: s.accessTokenExpiresAt.toISOString(),
        }
      : undefined,
  });

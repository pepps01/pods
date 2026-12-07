import type { Role, UserStatus } from '@pods/contracts';

export interface UserProfile {
  username: string;
  displayName: string;
  bio: string | null;
  avatarMediaId: string | null;
  interests: string[];
}

export interface ProfilePatch {
  displayName?: string;
  username?: string;
  bio?: string | null;
  avatarMediaId?: string | null;
  interests?: string[];
}

/** A user account with its profile. Never carries the password hash. */
export interface User {
  id: string;
  email: string;
  role: Role;
  status: UserStatus;
  emailVerifiedAt: Date | null;
  createdAt: Date;
  profile: UserProfile;
}

export interface NewUser {
  email: string;
  passwordHash: string;
  role?: Role;
  username: string;
  displayName: string;
}

export interface UserAccessPatch {
  role?: Role;
  status?: UserStatus;
}

export interface UserListFilter {
  q?: string;
  role?: Role;
  status?: UserStatus;
  /** Id of the last item on the previous page (ids are time-ordered UUIDv7). */
  cursor?: string;
  limit: number;
}

export interface UserCounts {
  total: number;
  readers: number;
  creators: number;
  admins: number;
  suspended: number;
  newLast7Days: number;
}

export const canSignIn = (u: User) => u.status === 'active';

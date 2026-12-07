import { AdminUser, MeResponse } from '@pods/contracts';
import type { User } from '../models/user.model';

export const toMeView = (u: User): MeResponse =>
  MeResponse.parse({
    id: u.id,
    email: u.email,
    role: u.role,
    status: u.status,
    emailVerified: u.emailVerifiedAt !== null,
    username: u.profile.username,
    displayName: u.profile.displayName,
    bio: u.profile.bio,
    avatarMediaId: u.profile.avatarMediaId,
    interests: u.profile.interests,
    createdAt: u.createdAt.toISOString(),
  });

export const toAdminUserView = (u: User): AdminUser =>
  AdminUser.parse({
    id: u.id,
    email: u.email,
    username: u.profile.username,
    displayName: u.profile.displayName,
    role: u.role,
    status: u.status,
    emailVerified: u.emailVerifiedAt !== null,
    createdAt: u.createdAt.toISOString(),
  });

import { z } from 'zod';

export const Role = z.enum(['reader', 'creator', 'admin']);
export type Role = z.infer<typeof Role>;

export const UserStatus = z.enum(['active', 'suspended']);
export type UserStatus = z.infer<typeof UserStatus>;

export const Username = z
  .string()
  .trim()
  .min(3, 'At least 3 characters')
  .max(30, 'At most 30 characters')
  .regex(/^[a-zA-Z0-9_]+$/, 'Letters, numbers and underscores only');

export const Password = z
  .string()
  .min(10, 'At least 10 characters')
  .max(200, 'At most 200 characters');

export const SignupRequest = z.object({
  email: z.email().trim().toLowerCase(),
  password: Password,
  displayName: z.string().trim().min(1).max(60),
  username: Username,
});
export type SignupRequest = z.infer<typeof SignupRequest>;

export const LoginRequest = z.object({
  email: z.email().trim().toLowerCase(),
  password: z.string().min(1).max(200),
});
export type LoginRequest = z.infer<typeof LoginRequest>;

/** Mobile sends this in the body; web relies on the httpOnly refresh cookie instead. */
export const RefreshRequest = z.object({ refreshToken: z.string().min(1).optional() }).default({});
export type RefreshRequest = z.infer<typeof RefreshRequest>;

export const MeResponse = z.object({
  id: z.uuid(),
  email: z.string(),
  role: Role,
  status: UserStatus,
  emailVerified: z.boolean(),
  username: z.string(),
  displayName: z.string(),
  bio: z.string().nullable(),
  avatarMediaId: z.uuid().nullable(),
  interests: z.array(z.string()),
  createdAt: z.iso.datetime(),
});
export type MeResponse = z.infer<typeof MeResponse>;

/** Tokens are only returned in the body to mobile clients (header `X-Pods-Client: mobile`). */
export const AuthTokens = z.object({
  accessToken: z.string(),
  refreshToken: z.string(),
  accessTokenExpiresAt: z.iso.datetime(),
});
export type AuthTokens = z.infer<typeof AuthTokens>;

export const AuthResponse = z.object({ user: MeResponse, tokens: AuthTokens.optional() });
export type AuthResponse = z.infer<typeof AuthResponse>;

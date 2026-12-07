import { z } from 'zod';
import { Password, Username } from './auth.js';

// Account management: email verification, password reset/change, profile, creator mode,
// data export and deletion; media uploads; push tokens; analytics.

// ── Email verification and passwords ────────────────────────────────────
export const TokenRequest = z.object({ token: z.string().min(20).max(200) });
export type TokenRequest = z.infer<typeof TokenRequest>;

export const ForgotPasswordRequest = z.object({ email: z.email().trim().toLowerCase() });
export type ForgotPasswordRequest = z.infer<typeof ForgotPasswordRequest>;

export const ResetPasswordRequest = z.object({ token: z.string().min(20).max(200), password: Password });
export type ResetPasswordRequest = z.infer<typeof ResetPasswordRequest>;

export const ChangePasswordRequest = z.object({ currentPassword: z.string().min(1).max(200), newPassword: Password });
export type ChangePasswordRequest = z.infer<typeof ChangePasswordRequest>;

/** Answer to "forgot password" and "resend": always the same, so it never reveals whether an account exists. */
export const Accepted = z.object({ ok: z.literal(true) });
export type Accepted = z.infer<typeof Accepted>;

// ── Profile ─────────────────────────────────────────────────────────────
export const BIO_MAX = 160;
export const MAX_INTERESTS = 10;

export const ProfileUpdate = z
  .object({
    displayName: z.string().trim().min(1, 'Enter a name').max(60),
    username: Username,
    bio: z.string().trim().max(BIO_MAX, `Up to ${BIO_MAX} characters`).nullable(),
    /** A finished `avatar` upload of yours, or null to remove it. */
    avatarMediaId: z.uuid().nullable(),
    interests: z.array(z.string().trim().min(1).max(30)).max(MAX_INTERESTS),
  })
  .partial()
  .refine((v) => Object.keys(v).length > 0, 'Nothing to update');
export type ProfileUpdate = z.infer<typeof ProfileUpdate>;

/** Deleting an account needs the password again. */
export const DeleteAccountRequest = z.object({ password: z.string().min(1).max(200) });
export type DeleteAccountRequest = z.infer<typeof DeleteAccountRequest>;

// ── Media ───────────────────────────────────────────────────────────────
export const MediaKind = z.enum(['avatar', 'cover', 'segment']);
export type MediaKind = z.infer<typeof MediaKind>;
export const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;
export const MEDIA_MAX_BYTES = 5 * 1024 * 1024;

export const MediaUploadRequest = z.object({
  kind: MediaKind,
  contentType: z.enum(IMAGE_TYPES, 'Use a JPEG, PNG or WebP image'),
  bytes: z
    .number()
    .int()
    .min(1)
    .max(MEDIA_MAX_BYTES, `Images can be up to ${MEDIA_MAX_BYTES / 1024 / 1024} MB`),
});
export type MediaUploadRequest = z.infer<typeof MediaUploadRequest>;

/** PUT the file to `uploadUrl` with exactly these headers, then call complete. */
export const MediaUpload = z.object({
  id: z.uuid(),
  uploadUrl: z.string(),
  headers: z.record(z.string(), z.string()),
  expiresAt: z.iso.datetime(),
});
export type MediaUpload = z.infer<typeof MediaUpload>;

export const MediaItem = z.object({ id: z.uuid(), kind: MediaKind, url: z.string() });
export type MediaItem = z.infer<typeof MediaItem>;

// ── Push notifications ──────────────────────────────────────────────────
export const PushTokenRequest = z.object({
  token: z.string().regex(/^(ExponentPushToken|ExpoPushToken)\[[^\]]{10,200}\]$/, 'Not an Expo push token'),
  platform: z.enum(['ios', 'android']),
});
export type PushTokenRequest = z.infer<typeof PushTokenRequest>;

// ── Analytics ───────────────────────────────────────────────────────────
export const AnalyticsEventName = z.enum(['story_open', 'segment_view', 'story_complete', 'paywall_view']);
export type AnalyticsEventName = z.infer<typeof AnalyticsEventName>;

export const AnalyticsEvent = z.object({
  event: AnalyticsEventName,
  storyId: z.uuid(),
  segmentPosition: z.number().int().min(0).max(1000).optional(),
  /** Client clock; the server keeps it only if it is within a day of now. */
  at: z.iso.datetime().optional(),
});
export type AnalyticsEvent = z.infer<typeof AnalyticsEvent>;

/** Batched; `anonId` is a random id the client keeps, so drop-off counts readers, not views. */
export const AnalyticsBatch = z.object({
  anonId: z.string().min(8).max(64).regex(/^[A-Za-z0-9_-]+$/),
  events: z.array(AnalyticsEvent).min(1).max(50),
});
export type AnalyticsBatch = z.infer<typeof AnalyticsBatch>;

export const StoryStats = z.object({
  storyId: z.uuid(),
  /** Last 30 days unless said otherwise. */
  opens: z.number().int(),
  readers: z.number().int(),
  completions: z.number().int(),
  paywallViews: z.number().int(),
  unlocks: z.number().int(),
  likes: z.number().int(),
  comments: z.number().int(),
  /** All-time reads counter. */
  readsCount: z.number().int(),
  /** Readers who reached each segment (index = position). Shows where people stop. */
  reached: z.array(z.number().int()),
  /** Readers per day, oldest first. */
  daily: z.array(z.object({ day: z.string(), readers: z.number().int() })),
});
export type StoryStats = z.infer<typeof StoryStats>;

// ── Admin ───────────────────────────────────────────────────────────────
export const RefundRequest = z.object({ reason: z.string().trim().min(3, 'Give a reason').max(500) });
export type RefundRequest = z.infer<typeof RefundRequest>;

export const RefundResult = z.object({
  paymentId: z.uuid(),
  status: z.literal('refunded'),
  /** Taken back from the writer's balance. */
  creatorShareMinor: z.string(),
  /** Some providers finish refunds later. */
  providerStatus: z.enum(['pending', 'processed']),
});
export type RefundResult = z.infer<typeof RefundResult>;

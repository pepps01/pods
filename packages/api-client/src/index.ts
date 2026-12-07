import {
  Accepted,
  MediaItem,
  MediaUpload,
  RefundResult,
  StoryStats,
  type AnalyticsBatch,
  type ChangePasswordRequest,
  type MediaKind,
  type ProfileUpdate,
  type PushTokenRequest,
  type RefundRequest,
  type ResetPasswordRequest,
} from '@pods/contracts';
import {
  AdminPaymentList,
  AdminWithdrawalList,
  BankList,
  EarningsSummary,
  EarningsTransactionList,
  PaymentsOverview,
  PayoutAccountResponse,
  ReconciliationLatest,
  ReconciliationReport,
  ResolvedAccount,
  StoryEarningsList,
  Withdrawal,
  WithdrawalList,
  type AdminPaymentQuery,
  type AdminWithdrawalQuery,
  type PayoutAccountInput,
  type WithdrawalCreate,
  CheckoutResponse,
  PaymentResult,
  type CheckoutCreate,
  AdminCategory,
  AdminCategoryList,
  AdminCollection,
  AdminCollectionList,
  AdminFeaturedItem,
  AdminFeaturedList,
  AdminReportList,
  BookmarkResponse,
  Comment,
  CommentList,
  Engagement,
  LikeResponse,
  ModerationResult,
  NotificationList,
  ReportAck,
  UnreadCount,
  ExploreResponse,
  FollowResponse,
  PublicProfile,
  RingList,
  SearchResponse,
  AdminMetrics,
  AdminStoryList,
  AdminUser,
  AdminUserList,
  AuditLogList,
  AuthResponse,
  CategoryListResponse,
  ErrorBody,
  HealthResponse,
  LibraryList,
  ReaderSegmentPage,
  ReaderStory,
  StoryCardList,
  MeResponse,
  SegmentsResponse,
  StudioStory,
  StudioStoryDetail,
  StudioStoryList,
  type AdminStoryListQuery,
  type AdminUserListQuery,
  type AdminUserPatch,
  type AuditLogQuery,
  type CategoryCreate,
  type CategoryUpdate,
  type CollectionCreate,
  type CollectionUpdate,
  type FeaturedCreate,
  type AdminReportQuery,
  type ModerationActionCreate,
  type NotificationsRead,
  type ReportCreate,
  type SearchQuery,
  type FeedQuery,
  type LibraryQuery,
  type ReaderSegmentsQuery,
  type ReadingProgressUpdate,
  type LoginRequest,
  type SegmentInput,
  type SignupRequest,
  type StoryCreate,
  type StoryListQuery,
  type StoryUpdate,
} from '@pods/contracts';
import { z } from 'zod';

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly fields?: Record<string, string[]>,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export interface ApiClientOptions {
  /** e.g. http://localhost:4000/api/v1, or /api/v1 in the browser (proxied by Next). */
  baseUrl: string;
  fetch?: typeof fetch;
  /** Extra headers on every request, e.g. the forwarded Cookie header on the server. */
  headers?: Record<string, string>;
  /** Returns the bearer token (mobile). Web relies on httpOnly cookies instead. */
  getAccessToken?: () => string | undefined | Promise<string | undefined>;
  /**
   * Called once when a request gets a 401. Return true if the session was refreshed,
   * and the request is retried once.
   */
  onUnauthorized?: () => Promise<boolean>;
}

const NoContent = z.undefined();
type Query = Record<string, string | number | undefined>;

const qs = (q?: Query) => {
  if (!q) return '';
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(q)) if (v !== undefined && v !== '') p.set(k, String(v));
  const s = p.toString();
  return s ? `?${s}` : '';
};

export function createApiClient(opts: ApiClientOptions) {
  const doFetch = opts.fetch ?? fetch;

  async function send(method: string, path: string, body: unknown, init?: RequestInit): Promise<Response> {
    const token = await opts.getAccessToken?.();
    return doFetch(`${opts.baseUrl}${path}`, {
      ...init,
      method,
      credentials: 'include',
      headers: {
        accept: 'application/json',
        ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
        ...(token ? { authorization: `Bearer ${token}` } : {}),
        ...opts.headers,
        ...(init?.headers as Record<string, string> | undefined),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  }

  async function request<S extends z.ZodType>(
    method: string,
    path: string,
    schema: S,
    body?: unknown,
    init?: RequestInit,
  ): Promise<z.infer<S>> {
    let res = await send(method, path, body, init);
    if (res.status === 401 && opts.onUnauthorized && !path.startsWith('/auth/')) {
      if (await opts.onUnauthorized()) res = await send(method, path, body, init);
    }
    const json: unknown = res.status === 204 ? undefined : await res.json().catch(() => undefined);
    if (!res.ok) {
      const parsed = ErrorBody.safeParse(json);
      if (parsed.success) {
        const { code, message, fields } = parsed.data.error;
        throw new ApiError(res.status, code, message, fields);
      }
      throw new ApiError(res.status, 'http_error', `Request failed with ${res.status}`);
    }
    return schema.parse(json);
  }

  return {
    request,
    health: (init?: RequestInit) => request('GET', '/health', HealthResponse, undefined, init),
    categories: {
      list: (init?: RequestInit) => request('GET', '/categories', CategoryListResponse, undefined, init),
    },
    auth: {
      signup: (body: SignupRequest, init?: RequestInit) => request('POST', '/auth/signup', AuthResponse, body, init),
      login: (body: LoginRequest, init?: RequestInit) => request('POST', '/auth/login', AuthResponse, body, init),
      /** Mobile passes its stored refresh token; web sends `{}` and relies on the cookie. */
      refresh: (refreshToken?: string, init?: RequestInit) =>
        request('POST', '/auth/refresh', AuthResponse, refreshToken ? { refreshToken } : {}, init),
      logout: (refreshToken?: string) =>
        request('POST', '/auth/logout', NoContent, refreshToken ? { refreshToken } : {}),
    },
    me: (init?: RequestInit) => request('GET', '/me', MeResponse, undefined, init),
    /** Stable URL of a public image (avatar or cover). Safe to put in <img src>. */
    mediaUrl: (id: string) => `${opts.baseUrl}/media/${id}`,
    account: {
      verifyEmail: (token: string) => request('POST', '/auth/verify-email', MeResponse, { token }),
      resendVerification: () => request('POST', '/me/verify-email/resend', Accepted, {}),
      forgotPassword: (email: string) => request('POST', '/auth/password/forgot', Accepted, { email }),
      resetPassword: (body: ResetPasswordRequest) => request('POST', '/auth/password/reset', Accepted, body),
      /** Signs other devices out; this one gets a fresh session. */
      changePassword: (body: ChangePasswordRequest) => request('POST', '/me/password', AuthResponse, body),
      updateProfile: (body: ProfileUpdate) => request('PATCH', '/me/profile', MeResponse, body),
      /** Needs a verified email. Returns a new session with the creator role. */
      becomeCreator: () => request('POST', '/me/creator', AuthResponse, {}),
      exportData: (init?: RequestInit) => request('GET', '/me/export', z.record(z.string(), z.unknown()), undefined, init),
      remove: (password: string) => request('DELETE', '/me', NoContent, { password }),
      registerPush: (body: PushTokenRequest) => request('PUT', '/me/push-tokens', NoContent, body),
      unregisterPush: (token: string) => request('DELETE', '/me/push-tokens', NoContent, { token }),
    },
    media: {
      createUpload: (body: { kind: MediaKind; contentType: 'image/jpeg' | 'image/png' | 'image/webp'; bytes: number }) =>
        request('POST', '/media/uploads', MediaUpload, body),
      complete: (id: string) => request('POST', `/media/${id}/complete`, MediaItem, {}),
      /** Upload in one call: ask for a URL, PUT the bytes straight to storage, then confirm. */
      upload: async (kind: MediaKind, file: Blob, contentType: 'image/jpeg' | 'image/png' | 'image/webp') => {
        const ticket = await request('POST', '/media/uploads', MediaUpload, { kind, contentType, bytes: file.size });
        const put = await doFetch(ticket.uploadUrl, { method: 'PUT', headers: ticket.headers, body: file });
        if (!put.ok) throw new ApiError(put.status, 'upload_failed', 'The image could not be uploaded. Try again.');
        return request('POST', `/media/${ticket.id}/complete`, MediaItem, {});
      },
    },
    analytics: {
      /** Fire-and-forget reader events. */
      send: (body: AnalyticsBatch) => request('POST', '/analytics/events', z.object({ accepted: z.number() }), body),
    },
    /** Reading history: `reading` = unfinished (Continue reading), `history` = everything. */
    library: (q: Partial<LibraryQuery> = {}, init?: RequestInit) =>
      request('GET', `/me/library${qs(q)}`, LibraryList, undefined, init),
    feed: {
      /** Newest published stories. */
      latest: (q: Partial<FeedQuery> = {}, init?: RequestInit) =>
        request('GET', `/feed/latest${qs(q)}`, StoryCardList, undefined, init),
      /** Stories from writers the caller follows (sign-in required). */
      following: (q: Partial<FeedQuery> = {}, init?: RequestInit) =>
        request('GET', `/feed/following${qs(q)}`, StoryCardList, undefined, init),
      /** Personal picks when signed in; the same as trending for visitors. */
      forYou: (q: Partial<FeedQuery> = {}, init?: RequestInit) =>
        request('GET', `/feed/for-you${qs(q)}`, StoryCardList, undefined, init),
      trending: (q: Partial<FeedQuery> = {}, init?: RequestInit) =>
        request('GET', `/feed/trending${qs(q)}`, StoryCardList, undefined, init),
      /** Followed writers who published in the last week (sign-in required). */
      rings: (init?: RequestInit) => request('GET', '/feed/rings', RingList, undefined, init),
    },
    users: {
      profile: (username: string, init?: RequestInit) =>
        request('GET', `/users/${encodeURIComponent(username)}`, PublicProfile, undefined, init),
      stories: (username: string, q: Partial<FeedQuery> = {}, init?: RequestInit) =>
        request('GET', `/users/${encodeURIComponent(username)}/stories${qs(q)}`, StoryCardList, undefined, init),
      follow: (id: string) => request('POST', `/users/${id}/follow`, FollowResponse, {}),
      unfollow: (id: string) => request('DELETE', `/users/${id}/follow`, FollowResponse),
    },
    categoryStories: (slug: string, q: Partial<FeedQuery> = {}, init?: RequestInit) =>
      request('GET', `/categories/${encodeURIComponent(slug)}/stories${qs(q)}`, StoryCardList, undefined, init),
    search: (q: Partial<SearchQuery> & { q: string }, init?: RequestInit) =>
      request('GET', `/search${qs(q)}`, SearchResponse, undefined, init),
    explore: (init?: RequestInit) => request('GET', '/explore', ExploreResponse, undefined, init),
    engagement: {
      /** Counts, plus the caller's like/bookmark state when signed in. */
      get: (storyId: string, init?: RequestInit) =>
        request('GET', `/stories/${storyId}/engagement`, Engagement, undefined, init),
      like: (storyId: string) => request('POST', `/stories/${storyId}/like`, LikeResponse, {}),
      unlike: (storyId: string) => request('DELETE', `/stories/${storyId}/like`, LikeResponse),
      bookmark: (storyId: string) => request('POST', `/stories/${storyId}/bookmark`, BookmarkResponse, {}),
      unbookmark: (storyId: string) => request('DELETE', `/stories/${storyId}/bookmark`, BookmarkResponse),
    },
    comments: {
      list: (storyId: string, cursor?: string, init?: RequestInit) =>
        request('GET', `/stories/${storyId}/comments${qs({ cursor })}`, CommentList, undefined, init),
      create: (storyId: string, body: string) => request('POST', `/stories/${storyId}/comments`, Comment, { body }),
      reply: (commentId: string, body: string) => request('POST', `/comments/${commentId}/replies`, Comment, { body }),
      remove: (commentId: string) => request('DELETE', `/comments/${commentId}`, NoContent),
    },
    notifications: {
      list: (cursor?: string, init?: RequestInit) =>
        request('GET', `/notifications${qs({ cursor })}`, NotificationList, undefined, init),
      unreadCount: (init?: RequestInit) => request('GET', '/notifications/unread-count', UnreadCount, undefined, init),
      markRead: (body: NotificationsRead = {}) => request('POST', '/notifications/read', NoContent, body),
    },
    report: (body: ReportCreate) => request('POST', '/reports', ReportAck, body),
    /** Starts a story unlock or a tip; open `authorizationUrl` next. */
    checkout: (body: CheckoutCreate) => request('POST', '/checkout', CheckoutResponse, body),
    payments: {
      /** After checkout: the payment's state (the API verifies with the provider if needed). */
      result: (reference: string, init?: RequestInit) =>
        request('GET', `/payments/${encodeURIComponent(reference)}`, PaymentResult, undefined, init),
      /** Development fake provider only. */
      fakeCheckout: (reference: string, init?: RequestInit) =>
        request('GET', `/payments/fake/${encodeURIComponent(reference)}`, PaymentResult, undefined, init),
      fakeComplete: (reference: string, outcome: 'success' | 'failed') =>
        request('POST', `/payments/fake/${encodeURIComponent(reference)}/complete`, NoContent, { outcome }),
    },
    reader: {
      /** By id or slug. Includes the caller's saved position when signed in. */
      story: (ref: string, init?: RequestInit) =>
        request('GET', `/stories/${encodeURIComponent(ref)}`, ReaderStory, undefined, init),
      segments: (id: string, q: Partial<ReaderSegmentsQuery> = {}, init?: RequestInit) =>
        request('GET', `/stories/${id}/segments${qs(q)}`, ReaderSegmentPage, undefined, init),
      related: (id: string, limit?: number, init?: RequestInit) =>
        request('GET', `/stories/${id}/related${qs({ limit })}`, StoryCardList, undefined, init),
      saveProgress: (body: ReadingProgressUpdate, init?: RequestInit) =>
        request('PUT', '/reading-progress', NoContent, body, init),
    },
    studio: {
      stories: (q: Partial<StoryListQuery> = {}, init?: RequestInit) =>
        request('GET', `/studio/stories${qs(q)}`, StudioStoryList, undefined, init),
      story: (id: string, init?: RequestInit) =>
        request('GET', `/studio/stories/${id}`, StudioStoryDetail, undefined, init),
      stats: (id: string, init?: RequestInit) => request('GET', `/studio/stories/${id}/stats`, StoryStats, undefined, init),
    },
    earnings: {
      summary: (init?: RequestInit) => request('GET', '/studio/earnings/summary', EarningsSummary, undefined, init),
      stories: (init?: RequestInit) => request('GET', '/studio/earnings/stories', StoryEarningsList, undefined, init),
      transactions: (q: { cursor?: string } = {}, init?: RequestInit) =>
        request('GET', `/studio/transactions${qs(q)}`, EarningsTransactionList, undefined, init),
      banks: (init?: RequestInit) => request('GET', '/studio/banks', BankList, undefined, init),
      account: (init?: RequestInit) => request('GET', '/studio/payout-account', PayoutAccountResponse, undefined, init),
      /** Name verification: whose account this is, before saving it. */
      resolveAccount: (body: PayoutAccountInput) => request('POST', '/studio/payout-account/resolve', ResolvedAccount, body),
      saveAccount: (body: PayoutAccountInput) => request('PUT', '/studio/payout-account', PayoutAccountResponse, body),
      withdraw: (body: WithdrawalCreate) => request('POST', '/studio/withdrawals', Withdrawal, body),
      withdrawals: (q: { cursor?: string } = {}, init?: RequestInit) =>
        request('GET', `/studio/withdrawals${qs(q)}`, WithdrawalList, undefined, init),
    },
    stories: {
      create: (body: StoryCreate) => request('POST', '/stories', StudioStoryDetail, body),
      update: (id: string, body: StoryUpdate) => request('PATCH', `/stories/${id}`, StudioStory, body),
      /** Full ordered replace. Send `id` for segments that already exist so they keep it. */
      replaceSegments: (id: string, segments: SegmentInput[]) =>
        request('PUT', `/stories/${id}/segments`, SegmentsResponse, { segments }),
      publish: (id: string) => request('POST', `/stories/${id}/publish`, StudioStory, {}),
      schedule: (id: string, at: Date | string) =>
        request('POST', `/stories/${id}/schedule`, StudioStory, {
          at: typeof at === 'string' ? at : at.toISOString(),
        }),
      unpublish: (id: string) => request('POST', `/stories/${id}/unpublish`, StudioStory, {}),
      remove: (id: string) => request('DELETE', `/stories/${id}`, NoContent),
    },
    admin: {
      metrics: (init?: RequestInit) => request('GET', '/admin/metrics', AdminMetrics, undefined, init),
      users: {
        list: (q: Partial<AdminUserListQuery> = {}, init?: RequestInit) =>
          request('GET', `/admin/users${qs(q)}`, AdminUserList, undefined, init),
        update: (id: string, body: AdminUserPatch) => request('PATCH', `/admin/users/${id}`, AdminUser, body),
      },
      categories: {
        list: (init?: RequestInit) => request('GET', '/admin/categories', AdminCategoryList, undefined, init),
        create: (body: CategoryCreate) => request('POST', '/admin/categories', AdminCategory, body),
        update: (id: string, body: CategoryUpdate) => request('PATCH', `/admin/categories/${id}`, AdminCategory, body),
        remove: (id: string) => request('DELETE', `/admin/categories/${id}`, NoContent),
      },
      stories: (q: Partial<AdminStoryListQuery> = {}, init?: RequestInit) =>
        request('GET', `/admin/stories${qs(q)}`, AdminStoryList, undefined, init),
      featured: {
        list: (init?: RequestInit) => request('GET', '/admin/featured', AdminFeaturedList, undefined, init),
        create: (body: FeaturedCreate) => request('POST', '/admin/featured', AdminFeaturedItem, body),
        remove: (id: string) => request('DELETE', `/admin/featured/${id}`, NoContent),
      },
      collections: {
        list: (init?: RequestInit) => request('GET', '/admin/collections', AdminCollectionList, undefined, init),
        create: (body: CollectionCreate) => request('POST', '/admin/collections', AdminCollection, body),
        update: (id: string, body: CollectionUpdate) => request('PATCH', `/admin/collections/${id}`, AdminCollection, body),
        remove: (id: string) => request('DELETE', `/admin/collections/${id}`, NoContent),
      },
      reports: (q: Partial<AdminReportQuery> = {}, init?: RequestInit) =>
        request('GET', `/admin/reports${qs(q)}`, AdminReportList, undefined, init),
      moderate: (body: ModerationActionCreate) => request('POST', '/admin/moderation-actions', ModerationResult, body),
      payments: {
        overview: (init?: RequestInit) => request('GET', '/admin/payments/overview', PaymentsOverview, undefined, init),
        list: (q: Partial<AdminPaymentQuery> = {}, init?: RequestInit) =>
          request('GET', `/admin/payments${qs(q)}`, AdminPaymentList, undefined, init),
        withdrawals: (q: Partial<AdminWithdrawalQuery> = {}, init?: RequestInit) =>
          request('GET', `/admin/withdrawals${qs(q)}`, AdminWithdrawalList, undefined, init),
        retryWithdrawal: (id: string) => request('POST', `/admin/withdrawals/${id}/retry`, Withdrawal, {}),
        reconciliation: (init?: RequestInit) => request('GET', '/admin/reconciliation', ReconciliationLatest, undefined, init),
        runReconciliation: () => request('POST', '/admin/reconciliation', ReconciliationReport, {}),
        refund: (id: string, body: RefundRequest) => request('POST', `/admin/payments/${id}/refund`, RefundResult, body),
      },
      auditLog: (q: Partial<AuditLogQuery> = {}, init?: RequestInit) =>
        request('GET', `/admin/audit-log${qs(q)}`, AuditLogList, undefined, init),
    },
  };
}

export type ApiClient = ReturnType<typeof createApiClient>;

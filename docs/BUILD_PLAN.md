# Pods — Architecture & Build Plan

Companion to [PRD.md](PRD.md).

## 1. Architecture

A **modular monolith**: one Node.js API, one Postgres database, and one worker process that shares the same codebase. Each module owns its own tables and exposes a service interface. Modules never query each other's tables directly. This lets us split a module out later without a rewrite.

The whole stack is TypeScript: the Node.js API, the Next.js web app and the React Native mobile app. Request/response schemas, the story splitter and design tokens are shared packages, so a contract change is a type error everywhere at once.

```
 Next.js web (reader, creator, admin)   React Native app (Expo, iOS/Android)
              │   shared TS API client + zod contracts
              └──────────────┬───────────────┘
                         HTTPS / JSON
                   ┌─────────▼─────────┐
                   │ Node API (NestJS) │  auth · users · creators · stories · feed
                   │  modular monolith │  engagement · notifications · payments
                   └──┬──────┬──────┬──┘  wallet · moderation · analytics · admin
                      │      │      │
               PostgreSQL  Redis  S3 (media, signed URLs) → CloudFront
                      │
                  RabbitMQ ──► Node worker (fan-out notifications, webhooks,
                                scheduled publishing, earnings clearing,
                                trending scores, image processing)
```

### Why each piece is there

| Piece | Used for | Not used for (yet) |
|---|---|---|
| PostgreSQL 16 | All system-of-record data, full-text search (`tsvector`) for MVP search | — |
| Redis 7 | Rate limits, hot feed/trending caches, short-lived reader prefetch cache, idempotency locks | Sessions (refresh tokens live in Postgres) |
| RabbitMQ | Jobs that must survive restarts and retry: payment webhooks, notifications, payouts, scheduled publish | Synchronous request paths |
| S3 + CloudFront | Avatars, covers, segment images; private paid media via signed URLs | — |
| Search engine | Not in MVP. Add OpenSearch/Meilisearch in Phase 4 if Postgres FTS is not enough | — |

### Key technical decisions

- **Backend stack:** Node.js 22 LTS, TypeScript (strict), **NestJS** on the Fastify adapter. NestJS modules map one-to-one to our domain modules and give us dependency injection, guards (auth/roles), pipes (validation) and OpenAPI generation. Data access is **Drizzle ORM** with SQL migrations from `drizzle-kit`; it keeps us close to SQL for partial indexes, `tsvector` search and partitioned tables. RabbitMQ is used through `amqplib`; the worker is a second NestJS entry point (`backend/src/worker.ts`) sharing the same modules. External services and their vendors are listed in [PROVIDERS.md](PROVIDERS.md).
- **Auth:** email/password (argon2id via `@node-rs/argon2`). Access JWT (15 min) + rotating refresh token (30 days, stored hashed, revocable). Web keeps both in `httpOnly`, `Secure`, `SameSite=Lax` cookies with CSRF protection. Mobile keeps them in Expo SecureStore. Role checks (`reader`, `creator`, `admin`) run in NestJS guards, and ownership checks run in services.
- **Segmentation:** a single TypeScript splitter in `packages/segmenter`, used live in the editor on web and mobile and by the API for imports. The server validates the PRD §7 limits. Segments have stable UUIDs and a `position` field. Reordering updates `position` only.
- **Paid content:** `GET /stories/:id/segments` returns the body of locked segments only when an entitlement exists. Otherwise it returns `{id, position, locked: true}`. Entitlement checks are cached in Redis for 60 seconds and invalidated when a purchase completes.
- **Reading progress:** the client sends `PUT /reading-progress` debounced every 2 seconds and on close. The server upserts by `segment_id` and also stores `position`, which is the fallback if the segment is deleted.
- **Feed (MVP):** fan-out on read. Following = recent published stories from followed creators (`stories(creator_id, published_at)` index). Trending = a score recomputed every 10 minutes by the worker into Redis (completions and likes weighted, decaying over time). For you = trending filtered by the user's top categories. Feeds use cursor pagination only.
- **Payments:** a `PaymentProvider` interface (`InitCheckout`, `VerifyWebhook`, `FetchTransaction`, `CreateRecipient`, `Payout`). Adapters are Paystack first, then Flutterwave, then Stripe where it supports the market. Purchases are fulfilled **only** from a verified webhook (or server-side verify), never from client redirects. Every provider event is stored with a unique `(provider, provider_event_id)` so handling is idempotent.
- **Ledger:** double-entry. Every money movement writes balanced `ledger_entries` inside one transaction. Wallet balances are a cached projection that a nightly job reconciles against the ledger. Amounts are `BIGINT` minor units plus a `currency CHAR(3)`. In Node, money columns are read as `bigint` (Drizzle `mode: "bigint"`) and never as JS `number`, and they are serialised as strings in JSON.
- **Observability:** structured JSON logs (`pino`) with request IDs; OpenTelemetry traces and metrics → CloudWatch/X-Ray (or Grafana Cloud); Sentry for web, mobile and API errors.
- **API contract:** zod schemas in `packages/contracts` are the source of truth. The API validates requests and responses with them, the web and mobile clients import them, and the OpenAPI 3.1 spec (`api/openapi.yaml`, for docs and external integrators) is generated from them in CI.

### Payment provider checks (do before Phase 3 build)

Confirm each of these against the provider's current docs and our merchant account. Do not assume any of them:

- [ ] Supported collection currencies and payment methods (cards, bank transfer, USSD, mobile money) for our merchant country.
- [ ] Payouts/transfers to Nigerian bank accounts: availability, fees, limits, and the account-name verification endpoint.
- [ ] International cards and non-NGN pricing, including who bears FX.
- [ ] Webhook signing method, retry policy and event types.
- [ ] Refund and chargeback flows and their timing (which sets the pending period).
- [ ] KYC requirements for us and for creators receiving payouts.
- [ ] Whether Stripe can serve our entity and creators at all, or only international readers.

## 2. Repository layout

```
pods/
├─ frontend/          @pods/web: Next.js 16 (App Router), TS, Tailwind v4
│                     routes: (main) / (reader) / studio / (admin) /admin
├─ mobile/            React Native via Expo (expo-router, EAS builds) — starts at M8
├─ backend/           @pods/api: Node.js 22+, NestJS 12 (Fastify adapter), Drizzle ORM
│  ├─ src/main.ts (HTTP), src/worker.ts (queue consumers + cron)
│  ├─ src/modules/<module>/   MVC + repository layers (see below)
│  ├─ src/platform/{config,db,redis,mq,storage,mail,http}   ports + adapters
│  ├─ src/db/schema/*.ts   Drizzle table definitions (persistence only)
│  └─ drizzle/             generated SQL migrations (reviewed, committed)
├─ packages/
│  ├─ contracts/      zod request/response schemas + inferred types
│  ├─ api-client/     typed fetch client built on contracts (web + mobile)
│  ├─ segmenter/      story → segments splitter + tests
│  └─ tokens/         design tokens (colours, type, spacing) for web + mobile
├─ api/openapi.yaml   generated from contracts
├─ infra/             docker-compose.yml (local), Terraform (AWS)
├─ docs/
└─ .github/workflows/
```

Tooling: pnpm workspaces + Turborepo across all apps and packages; TypeScript strict everywhere; Drizzle + `drizzle-kit` for schema and migrations; ESLint + Prettier; Vitest for unit tests.

The admin dashboard lives inside the web app under `/admin`, behind the `admin` role and a separate audit log, so there is no third app to maintain.

### Backend layering: MVC + Repository

The API follows **MVC with the Repository pattern**. Because the API returns JSON rather than HTML, the **View** is a presenter that turns a model into the response shape. The web and mobile apps render the screens.

```
HTTP request
  → Controller   routing, auth guard, validate input (zod DTO), call one service method, return a view
  → Service      business rules, permissions, transactions, events; talks only to repository interfaces
  → Repository   data access only; the only layer that imports Drizzle / SQL
  → PostgreSQL
Model  = domain types used by services (Story, Segment, Wallet…), independent of Drizzle
View   = presenters: Model → response DTO from packages/contracts (hides locked text, formats money as strings)
```

Each module has the same shape. Here is `stories` as the example:

```
src/modules/stories/
├─ stories.module.ts                  wires controller, service, repositories (NestJS DI)
├─ controllers/
│  ├─ stories.controller.ts           GET /stories/:id, POST /stories, PATCH …
│  └─ segments.controller.ts          GET/PUT /stories/:id/segments
├─ services/
│  ├─ stories.service.ts              create, publish, schedule, edit rules
│  └─ segment-access.service.ts       entitlement check for paid segments
├─ repositories/
│  ├─ stories.repository.ts           interface StoriesRepository + DI token
│  ├─ stories.repository.drizzle.ts   DrizzleStoriesRepository implements StoriesRepository
│  ├─ segments.repository.ts
│  └─ segments.repository.drizzle.ts
├─ models/
│  ├─ story.model.ts                  Story, StoryStatus, StoryAccess
│  └─ segment.model.ts
├─ views/
│  ├─ story.view.ts                   toStoryView(story, viewer) → StoryResponse
│  └─ segment.view.ts                 toSegmentView(seg, unlocked) → locked stub or full body
├─ dto/                               re-exports zod schemas from packages/contracts
└─ __tests__/                         service tests use in-memory repository fakes
```

A repository is an interface plus one Drizzle implementation:

```ts
// repositories/stories.repository.ts
export const STORIES_REPOSITORY = Symbol('StoriesRepository');
export interface StoriesRepository {
  findById(id: string, tx?: Tx): Promise<Story | null>;
  findPublishedByCreator(creatorId: string, page: Cursor): Promise<Page<Story>>;
  create(input: NewStory, tx?: Tx): Promise<Story>;
  update(id: string, patch: StoryPatch, tx?: Tx): Promise<Story>;
  softDelete(id: string, tx?: Tx): Promise<void>;
}

// services/stories.service.ts
@Injectable()
export class StoriesService {
  constructor(
    @Inject(STORIES_REPOSITORY) private readonly stories: StoriesRepository,
    @Inject(SEGMENTS_REPOSITORY) private readonly segments: SegmentsRepository,
    private readonly uow: UnitOfWork,
  ) {}

  async publish(storyId: string, actor: Actor): Promise<Story> {
    return this.uow.run(async (tx) => {
      const story = await this.stories.findById(storyId, tx);
      if (!story) throw new NotFoundError('story');
      assertOwner(story, actor);
      assertPublishable(story, await this.segments.countByStory(storyId, tx));
      return this.stories.update(storyId, { status: 'published', publishedAt: new Date() }, tx);
    });
  }
}

// controllers/stories.controller.ts
@Controller('stories')
export class StoriesController {
  constructor(private readonly service: StoriesService) {}

  @Post(':id/publish')
  @Roles('creator')
  async publish(@Param('id', UuidPipe) id: string, @CurrentUser() actor: Actor) {
    return toStoryView(await this.service.publish(id, actor), actor);
  }
}
```

**Layer rules**, enforced in CI with `eslint-plugin-boundaries`:

| Layer | May import | Must not |
|---|---|---|
| Controller | services, views, dto, guards | repositories, Drizzle, other modules' services |
| Service | repository **interfaces**, models, other modules' **public services**, platform (mq, cache, storage) | Drizzle, `db/schema`, HTTP types (`Request`, `Reply`) |
| Repository | Drizzle, `db/schema`, models | services, controllers, business rules |
| View | models, contracts | repositories, services |
| Model | nothing app-specific | Drizzle types |

- **Transactions:** a `UnitOfWork` service opens a Drizzle transaction and passes `tx` to repository calls. This is required for multi-table writes: publishing, purchases, ledger postings and withdrawals.
- **Cross-module access** goes through the other module's service. For example, `payments` calls `EntitlementsService.grant()` and never writes to the `purchases` table itself.
- **The worker** reuses the same services. Queue consumers are thin "controllers" for messages.
- **Testing:** services are unit-tested against in-memory repository fakes (fast, no database). Each Drizzle repository has integration tests against real Postgres via Testcontainers.

## 3. Database schema

All tables: `id UUID PRIMARY KEY` (UUIDv7, time-ordered), `created_at`, `updated_at TIMESTAMPTZ`. Tables with user content also get `deleted_at` (soft delete). Every foreign key is indexed.

### Identity
| Table | Key columns | Indexes / constraints |
|---|---|---|
| `users` | email (citext), password_hash, role (`reader`/`creator`/`admin`), email_verified_at, status (`active`/`suspended`), deleted_at | unique(email) where not deleted |
| `user_profiles` | user_id, username (citext), display_name, bio, avatar_media_id, interests text[] | unique(username) |
| `creator_profiles` | user_id, headline, links jsonb, tips_enabled, payout_status, follower_count, total_reads (counters updated by the worker) | unique(user_id) |
| `refresh_tokens` | user_id, token_hash, expires_at, revoked_at, user_agent | index(user_id) |

### Content
| Table | Key columns | Indexes / constraints |
|---|---|---|
| `stories` | creator_id, title, slug, cover_media_id, cover_color, status (`draft`/`scheduled`/`published`/`hidden`), access (`free`/`preview_paid`/`paid`), free_segment_count, price_minor, currency, series_id null, episode_number, scheduled_at, published_at, reads_count, likes_count, comments_count, search tsvector, deleted_at | (creator_id, published_at desc); (status, published_at desc); GIN(search) |
| `story_segments` | story_id, position, body text, media_id null, link_url null, char_count | unique(story_id, position) deferrable; check(char_count ≤ 1200) |
| `story_media` | owner_id, s3_key, kind (`image`), mime, width, height, bytes, is_private | index(owner_id) |
| `series` | creator_id, title, description | (creator_id) |
| `categories` | name, slug, sort_order | unique(slug) |
| `tags` | name (citext) | unique(name) |
| `story_categories` | story_id, category_id | PK(story_id, category_id) |
| `story_tags` | story_id, tag_id | PK(story_id, tag_id) |

### Social
| Table | Key columns | Indexes / constraints |
|---|---|---|
| `follows` | follower_id, creator_id | PK(follower_id, creator_id); index(creator_id) |
| `likes` | user_id, story_id | PK(user_id, story_id); index(story_id) |
| `comments` | story_id, user_id, parent_id null, body, deleted_at | (story_id, created_at); (parent_id) |
| `bookmarks` | user_id, story_id | PK(user_id, story_id) |
| `reading_history` | user_id, story_id, segment_id, position, completed_at, last_read_at | unique(user_id, story_id); (user_id, last_read_at desc) |
| `notifications` | user_id, type, actor_id, story_id, comment_id, read_at | (user_id, created_at desc) where read_at is null |
| `push_tokens` | user_id, expo_token, platform | unique(expo_token) |

> The brief lists `comment_replies` as a separate table. Replies go into `comments` through `parent_id` instead, limited to one level. That keeps a single query and a single moderation path. A view named `comment_replies` can expose them if reporting needs it.

### Money
| Table | Key columns | Indexes / constraints |
|---|---|---|
| `payments` | user_id, provider, provider_ref, kind (`purchase`/`tip`), amount_minor, currency, status (`initiated`/`succeeded`/`failed`/`refunded`), raw jsonb | unique(provider, provider_ref) |
| `payment_events` | provider, provider_event_id, type, payload, processed_at | unique(provider, provider_event_id) |
| `purchases` | user_id, story_id, payment_id, price_minor, currency, refunded_at | unique(user_id, story_id) where refunded_at is null — **this is the entitlement** |
| `tips` | from_user_id, creator_id, story_id null, payment_id, amount_minor, message | (creator_id, created_at) |
| `wallets` | owner_type (`creator`/`platform`/`provider_clearing`), owner_id, currency, available_minor, pending_minor (cached) | unique(owner_type, owner_id, currency) |
| `ledger_entries` | txn_id, wallet_id, direction (`debit`/`credit`), amount_minor > 0, bucket (`pending`/`available`), ref_type, ref_id, available_at | (wallet_id, created_at); a check run at the end of each transaction keeps debits equal to credits per txn_id |
| `creator_earnings` | creator_id, story_id, day, gross_minor, fee_minor, net_minor, unlocks, tips | unique(creator_id, story_id, day), the earnings dashboard rollup |
| `payout_accounts` | creator_id, provider, bank_code, account_last4, account_name, provider_recipient_code, verified_at | (creator_id) |
| `withdrawals` | creator_id, wallet_id, payout_account_id, amount_minor, status (`requested`/`processing`/`paid`/`failed`), provider_ref, failure_reason | (creator_id, created_at desc) |

### Trust & analytics
| Table | Key columns | Indexes / constraints |
|---|---|---|
| `reports` | reporter_id, target_type (`story`/`comment`/`user`), target_id, reason, details, status (`open`/`actioned`/`dismissed`) | (status, created_at) |
| `moderation_actions` | admin_id, target_type, target_id, action (`hide`/`restore`/`suspend`/`warn`/`refund`), reason, report_id | (target_type, target_id) |
| `admin_audit_log` | admin_id, action, entity, entity_id, before jsonb, after jsonb | (admin_id, created_at) |
| `analytics_events` | user_id null, anon_id, event (`story_open`/`segment_view`/`story_complete`/`paywall_view`/`unlock`), story_id, segment_position, props jsonb, occurred_at | partitioned by month on occurred_at; BRIN(occurred_at) |
| `featured_items` | kind (`story`/`creator`/`collection`), ref_id, starts_at, ends_at, sort_order, promoted bool | (kind, starts_at) |
| `collections` / `collection_items` | title, description / collection_id, story_id, position | — |

## 4. API (v1)

Base path `/api/v1`. JSON throughout, cursor pagination (`?cursor=&limit=`), and error body `{error: {code, message, fields?}}`. All mutating endpoints accept an `Idempotency-Key` header.

| Area | Endpoints |
|---|---|
| Auth | `POST /auth/signup` · `POST /auth/login` · `POST /auth/refresh` · `POST /auth/logout` · `POST /auth/verify-email` · `POST /auth/password/forgot` · `POST /auth/password/reset` |
| Me | `GET /me` · `PATCH /me/profile` · `POST /me/creator` (become creator) · `GET /me/library?tab=reading\|saved\|history` · `DELETE /me` · `GET /me/export` |
| Users | `GET /users/:username` · `GET /users/:username/stories` · `POST /users/:id/follow` · `DELETE /users/:id/follow` · `GET /users/:id/followers` |
| Stories (read) | `GET /stories/:id` · `GET /stories/:id/segments?from=&limit=` (gated) · `GET /stories/:id/related` · `GET /s/:slug` (public share metadata) |
| Stories (write) | `POST /stories` · `PATCH /stories/:id` · `PUT /stories/:id/segments` (full replace, keeps IDs) · `POST /stories/:id/publish` · `POST /stories/:id/schedule` · `POST /stories/:id/unpublish` · `DELETE /stories/:id` |
| Media | `POST /media/uploads` (presigned S3 PUT) · `POST /media/:id/complete` |
| Feed & discovery | `GET /feed/following` · `GET /feed/for-you` · `GET /feed/trending` · `GET /feed/rings` · `GET /search?q=&type=` · `GET /categories` · `GET /categories/:slug/stories` · `GET /explore` (featured creators + collections) |
| Reading | `PUT /reading-progress` `{story_id, segment_id, position}` · `POST /analytics/events` (batched) |
| Engagement | `POST/DELETE /stories/:id/like` · `POST/DELETE /stories/:id/bookmark` · `GET/POST /stories/:id/comments` · `POST /comments/:id/replies` · `DELETE /comments/:id` · `POST /reports` |
| Notifications | `GET /notifications` · `POST /notifications/read` · `POST /me/push-tokens` |
| Payments | `POST /checkout/story/:id` → provider checkout URL · `POST /checkout/tip` · `POST /webhooks/:provider` (signature-verified, no auth) · `GET /me/purchases` |
| Creator studio | `GET /studio/stories` · `GET /studio/stories/:id/stats` · `GET /studio/earnings/summary` · `GET /studio/earnings/stories` · `GET /studio/transactions` · `GET/POST /studio/payout-accounts` · `POST /studio/withdrawals` · `GET /studio/withdrawals` |
| Admin | `GET /admin/users` · `PATCH /admin/users/:id` · `GET /admin/stories` · `GET /admin/reports` · `POST /admin/moderation-actions` · `GET /admin/payments` · `GET /admin/withdrawals` · `POST /admin/withdrawals/:id/retry` · `GET/POST /admin/featured` · `GET /admin/metrics` |

## 5. Design system → code

Tokens from the design canvas go into `packages/tokens`, are exported as Tailwind theme values and CSS variables (web) and as a TS object (mobile).

| Token | Value | Use |
|---|---|---|
| `ink` | #121212 | Text, primary buttons, nav |
| `night` | #0E0D0C | Reader background |
| `ember` | #FF5A36 | Rings, progress bars, paid CTAs (dark text on top) |
| `ember-text` | #B8381A | Links and accents on light backgrounds |
| `ground` / `surface` / `line` / `muted` | #F5F4F1 / #FFFFFF / #E7E5E1 / #6B6862 | App chrome |
| Cover set | #1F3A5F #2F5D50 #6A3B5C #8A4B2A #3D3A6B #121212 | Default story covers |
| Font | **Lato** everywhere: 900 for display and titles, 400 for reading (24/36 in the reader), 400/700 for UI | Self-hosted via `next/font/google` / `@expo-google-fonts/lato` |
| Radius | 14 tiles · 18–20 cards · full pills | |
| Motion | Segment slide 220 ms; cross-fade when reduced motion is on | |

## 6. Milestones

Each milestone ends with working features through the real API and database, plus tests, and is deployed to staging. Sizes assume one full-stack engineer. Treat them as relative, not as commitments.

| # | Milestone | Delivers | Done when |
|---|---|---|---|
| **M0** | Foundations (S) | Monorepo, docker-compose (Postgres, Redis, RabbitMQ, MinIO), NestJS API skeleton with config/logging/health, Drizzle + migrations, contracts package + API client, Next.js shell with tokens and bottom nav, CI (lint, test, build) | `docker compose up` gives a running web app that talks to the API; CI is green |
| **M1** | Accounts & profiles (M) | Signup/login/refresh/logout, email verification (dev mail catcher), password reset, profile edit, avatar upload, become-creator | Auth flows are covered by API tests and a Playwright test; role middleware is enforced |
| **M2** | Create & publish (L) | `packages/segmenter`, editor (write/paste, split, merge, reorder, image/link per segment), drafts with auto-save, cover, category/tags, publish now / schedule (worker), edit after publish | A creator pastes a story and publishes it; it appears in the DB with stable segment IDs; the scheduled one goes live on time |
| **M3** | Story reader (L) | Full-screen reader: progress bars, tap/swipe/hold, auto-advance, prefetching the next 3 segments, reading progress with resume, end screen, public share route with OG tags | The PRD performance and accessibility targets are met on a mid-range Android device; reading resumes across devices |
| **M4** | Discovery & following (M) | Follow/unfollow, rings, Following / For you / Trending feeds, Explore (categories, featured, collections), Postgres full-text search, trending job | A new user can find, follow and read creators with no admin help |
| **M5** | Social (M) | Likes, comments + replies, bookmarks, Library tabs, share links, in-app notifications (worker fan-out), reports + a basic admin moderation queue | **Phase 1 + 2 web beta.** Invite-only testing with real writers starts here |
| **M6** | Payments & entitlements (L) | Provider checks (§1) done, `PaymentProvider` + Paystack adapter, checkout for paid / preview-paid stories, webhook handling, purchases, tips, double-entry ledger, wallets | Sandbox purchase → webhook → unlock completes from start to finish; replaying the webhook is idempotent; the ledger balances in property tests |
| **M7** | Creator earnings (M) | Earnings dashboard, earnings per story, transactions, pending → available clearing job, payout accounts with name verification, withdrawals, admin payments and withdrawals views, reconciliation job | A creator withdraws in sandbox; reconciliation reports zero drift |
| **M8** | Mobile app (L) | React Native (Expo) app reusing `contracts`, `api-client`, `segmenter` and `tokens`: reader, feeds, library, profile, create, push notifications, deep links from share URLs | TestFlight / Play internal-testing builds; parity with the web for reading |
| **M9** | Admin & hardening (M) | Full admin dashboard (users, creators, stories, featured/promoted, metrics), audit log, rate limits tuned, load test of feed and reader, security review, data export/delete | Load test passes 10× the expected launch traffic; security issues are fixed |
| **M10** | Growth (ongoing) | Better recommendations, promoted stories, creator analytics (drop-off per segment), subscriptions, audio | Prioritised from beta data |

**Order rationale:** the reader and the editor (M2–M3) come before the social features because they are the product. Money (M6–M7) comes after the beta has real readers to pay. Mobile starts after the reading experience is proven on the web, so it builds against a stable API.

## 7. Quality, testing, deployment

- **API (Node):** Vitest unit tests for services; Supertest HTTP tests per controller; integration tests against real Postgres/Redis/RabbitMQ via Testcontainers; `fast-check` property tests for the ledger (balances always net to zero) and the segmenter.
- **Web:** Vitest for components and the segmenter; Playwright end-to-end tests for signup, publish, read/resume, purchase (sandbox) and withdraw; axe accessibility checks in CI.
- **Contract:** integration tests parse every response with its zod schema; CI regenerates `api/openapi.yaml` and fails if the committed copy is stale.
- **CI (GitHub Actions):** lint → test → build images → push to ECR → deploy to staging automatically on `main`; production deploys from a tagged release with manual approval.
- **AWS:** ECS Fargate (api, worker), RDS Postgres (Multi-AZ in prod), ElastiCache Redis, Amazon MQ for RabbitMQ, S3 + CloudFront, Secrets Manager, all defined in Terraform. Web on Vercel or ECS (to decide in M0; Vercel is faster to start).
- **Docs** kept in the repo: `docs/PRD.md`, this plan, `docs/API.md` (rendered from OpenAPI), `docs/DEPLOY.md`, and `docs/RUNBOOK.md` (payments incidents, webhook replays, reconciliation).

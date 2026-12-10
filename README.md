# Pods

Mobile-first social storytelling: stories you read like a status. See [docs/PRD.md](docs/PRD.md), [docs/BUILD_PLAN.md](docs/BUILD_PLAN.md) and [docs/PROVIDERS.md](docs/PROVIDERS.md).

| Folder | Package | What |
|---|---|---|
| `backend/` | `@pods/api` | NestJS (Fastify) API + worker, Drizzle, MVC + Repository |
| `frontend/` | `@pods/web` | Next.js web app (reader, studio, admin) |
| `mobile/` | `@pods/mobile` | Expo app (iOS + Android) |
| `packages/contracts` | `@pods/contracts` | zod request/response schemas (source of truth) |
| `packages/api-client` | `@pods/api-client` | typed fetch client for web + mobile |
| `packages/segmenter` | `@pods/segmenter` | splits a story into segments, plus shared reader timing (editor, reader, API) |
| `packages/tokens` | `@pods/tokens` | design tokens from the design canvas |
| `infra/` | — | docker-compose for local dependencies |

## Run it locally

Requires Node 22+, pnpm and Docker.

```sh
pnpm install
pnpm infra:up                  # Postgres, Redis, RabbitMQ, S3 (SeaweedFS), Mailpit
cp .env.example backend/.env   # already matches docker-compose
pnpm build                     # builds the shared packages
pnpm db:migrate && pnpm db:seed
pnpm dev                       # API on :4000, web on :3000
pnpm --filter @pods/api dev:worker   # worker, in a second terminal (scheduled publishing, trending, notifications)
```

### First admin

```sh
pnpm --filter @pods/api admin:create --email you@example.com --username you --name "Your Name"
```

It asks for a password (or reads `ADMIN_PASSWORD`). Running it with an existing account's email promotes that account. Then sign in at http://localhost:3000/login and open http://localhost:3000/admin.

### Mobile app

```sh
pnpm --filter @pods/mobile dev   # then scan the QR code with Expo Go
```

The app calls the API on your computer's LAN address (port 4000), so the phone must be on the same Wi-Fi, and Windows Firewall must allow Node on private networks. Set `EXPO_PUBLIC_API_URL` to use another API.

| URL | What |
|---|---|
| http://localhost:3000 | Web app |
| http://localhost:3000/studio | Studio: write, schedule and publish (creator or admin) |
| http://localhost:3000/profile | Account: edit profile and photo, confirm email, become a creator, change password, download data, delete account |
| http://localhost:3000/forgot-password | Password reset (the link arrives in Mailpit) |
| http://localhost:3000/studio/<id>/stats | Story stats: readers, finishes, unlocks, where readers stop, readers per day |
| http://localhost:3000/studio/earnings | Earnings: balances, bank account, withdrawals, per-story totals, activity |
| http://localhost:3000/s/<slug> | Story reader (public link; shows preview cards when shared) |
| http://localhost:3000/library | Library: Reading, Saved and History |
| http://localhost:3000/notifications | Notifications (likes, comments, replies, follows, new stories, moderation) |
| http://localhost:3000/explore | Explore: search, categories, featured, collections, trending |
| http://localhost:3000/u/<username> | Public profile with Follow |
| http://localhost:3000/admin | Admin (admin role only): Reports queue, Payments (with ledger reconciliation), Withdrawals |
| http://localhost:3000/dev/checkout/<ref> | Fake checkout page (only with `PAYMENT_PROVIDER=fake`): Pay or Fail a test payment |
| http://localhost:3000/payments/return | Where checkout sends the payer back (the app gets `pods://payments/return`) |
| http://localhost:4000/api/v1/health | API health (200 when DB, Redis and RabbitMQ are up) |
| http://localhost:8025 | Mailpit inbox (all dev email) |
| http://localhost:15672 | RabbitMQ console (pods / pods) |

### Accounts, images, push and stats

- **Email links:** sign-up sends a confirmation link and "Forgot password?" sends a reset link; both arrive in Mailpit (http://localhost:8025). Readers become creators themselves from their profile once the email is confirmed.
- **Images:** avatars, story covers and segment images are uploaded straight from the browser or phone to storage with a short-lived signed URL, up to 5 MB (JPEG, PNG, WebP). Covers and avatars are public (`/api/v1/media/<id>` redirects to them); segment images are private and only shown to readers who may read that segment. Browser uploads need CORS on the buckets (allow `PUT` from `http://localhost:3000`).
- **Push:** the app registers its Expo push token after sign-in. With `PUSH_DRIVER=log` (the default) pushes are only written to the API log; `PUSH_DRIVER=expo` sends them through Expo's push service, which delivers to Android through Firebase Cloud Messaging and to iPhones through APNs. To switch on real pushes:
  1. `eas init` in `mobile/`, then set `EAS_PROJECT_ID` (in EAS environment variables, or your shell for local builds).
  2. Create a Firebase project, add an Android app with package `ng.pods.app`, and download `google-services.json`. Put it in `mobile/` for local builds (it is git-ignored), or upload it as the EAS **file** variable `GOOGLE_SERVICES_JSON`. `mobile/app.config.ts` picks up either.
  3. In Firebase, create a service-account key for FCM v1 and upload it with `eas credentials` (Android → Push Notifications). iOS needs no Firebase: EAS sets up the APNs key.
  4. Build a development build (`eas build --profile development`); Expo Go cannot receive these pushes. Set `PUSH_DRIVER=expo` (and optionally `EXPO_ACCESS_TOKEN`) on the API.

### Light and dark mode

Web and mobile follow the system setting by default; people can pick System, Light or Dark under Profile → Appearance (web) or Account → Appearance (mobile). The story reader is always dark.

- Colours are roles, not hues: `packages/tokens` has `colors` (light) and `darkColors` with the same names, and `tokens.test.ts` checks WCAG AA contrast for both. In dark mode `ink` turns light and `surface` dark, so text on an `ink` button uses `on-ink`; text on `ember` or white uses the fixed `night`.
- Web: `<html data-theme>` is set by a small script in `app/layout.tsx` before the page paints; `tokens.css` swaps the CSS variables. Use the role classes (`bg-surface`, `text-ink`, `text-muted`, `bg-success-soft`…) rather than raw hex values.
- Mobile: `useColors()` for inline colours and `useStyles(makeStyles)` for style sheets (`src/theme.ts`); reader screens use the fixed `nightColors`.
- **Stats:** readers' devices send batched events (open, each screen, paywall, finish); writers see them on the story's stats page.
- **Refunds:** Admin → Payments → Refund… reverses a sale in the ledger, removes the reader's access and asks the provider to refund. It is refused if the writer has already withdrawn the money.
- **Deep links:** `pods://` links and, once the domain is live, `https://pods.ng/s/…`, `/u/…`, `/verify-email` and `/reset-password` open the app. The web serves `/.well-known/apple-app-site-association` (`APPLE_TEAM_ID`) and `/.well-known/assetlinks.json` (`ANDROID_CERT_SHA256`).

### Payments

Readers can unlock paid or preview-paid stories and tip writers. The platform keeps 20% (`PLATFORM_FEE_BPS=2000`); the writer gets the rest minus the payment provider's fee, pending for 3 days (`EARNINGS_PENDING_DAYS=3`). Every payment is posted to a double-entry ledger.

- **Development:** `PAYMENT_PROVIDER=fake` (the default). Checkout opens `/dev/checkout/<ref>`, where **Pay** or **Fail** sends a signed webhook to the API, exactly like a real provider. The API refuses to start with the fake provider in production.
- **Earnings:** a worker job moves earnings from pending to available every minute once their date passes. Withdrawals need a bank account checked with the bank (name verification), are at least ₦5,000, and the platform pays the transfer fee. Requesting one takes the money out of the balance at once; the worker sends it, retries with backoff (2, 4, 8, 16 min), and after 5 failed sends an admin can retry it. A failed transfer returns the money. Reconciliation (cached wallet balances against the ledger) runs nightly and from Admin → Payments.
- **Fake bank accounts:** any 10-digit number works; `0000000000` does not exist; numbers ending in `0001` exist but every transfer to them fails.
- **Testing withdrawals locally:** set `EARNINGS_PENDING_DAYS=0` so earnings clear within a minute.
- **Paystack:** set `PAYMENT_PROVIDER=paystack` and `PAYSTACK_SECRET_KEY=sk_test_…`, then point the Paystack dashboard webhook at `https://<api-host>/api/v1/webhooks/paystack` (locally, use a tunnel such as ngrok to port 4000). The return page also verifies each payment with Paystack, so it settles even if a webhook is late. For payouts, turn off "OTP for transfers" in the Paystack dashboard (otherwise transfers wait for an OTP) and fund the transfer balance; the same webhook URL receives `transfer.success`, `transfer.failed` and `transfer.reversed`.

## Backend layering

Each module in `backend/src/modules/<name>/` has `controllers/ → services/ → repositories/` plus `models/` and `views/`. `categories` is the reference module. Copy its shape for new modules. Layer rules are in BUILD_PLAN §2 and are checked by ESLint.

## Checks

```sh
pnpm lint && pnpm typecheck && pnpm test
pnpm --filter @pods/api openapi        # regenerate docs/openapi.json (CI fails if it is stale)
pnpm --filter @pods/e2e e2e:install    # once: Playwright's Chromium
pnpm --filter @pods/e2e e2e            # end-to-end, against the running stack (fake payments)
k6 run infra/loadtest/feed-reader.js   # load test (see infra/loadtest/README.md)
```

Security notes and open items: [docs/SECURITY.md](docs/SECURITY.md). AWS Terraform skeleton (not applied): [infra/terraform](infra/terraform).

## Deploying

Free test deployment (Vercel + Render + Supabase, Paystack test mode; Redis and RabbitMQ replaced by in-process fallbacks on a single instance): [docs/DEPLOY.md](docs/DEPLOY.md).

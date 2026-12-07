# Pods — Service Providers

Companion to [BUILD_PLAN.md](BUILD_PLAN.md). Status: **proposed, 1 Dec 2026**. Each row is a recommendation for us to discuss; nothing here is signed up for yet.

The code doesn't depend on any one vendor. Every external service sits behind a port in `backend/src/platform/*` or a module interface (`PaymentProvider`, `MailerPort`, `StoragePort`, …), so switching later means writing one adapter and changing one env var.

Prices and features change often, and the Nigerian payment and messaging market changes fastest. Confirm every "verify" item against the provider's current docs and our account before integrating.

## Summary

| Service | Recommended | Alternative | Needed by | Decision owner |
|---|---|---|---|---|
| Cloud | **AWS**, `eu-west-1` (Ireland) or `eu-west-2` (London) | `af-south-1` (Cape Town) | M0 staging | Eng |
| API + worker hosting | **ECS Fargate** | AWS App Runner (simpler, less control) | M0 staging | Eng |
| Web hosting (Next.js) | **Vercel** | ECS Fargate behind CloudFront | M0 staging | Eng |
| Postgres | **Amazon RDS for PostgreSQL 16** | Neon / Supabase for staging only | M0 | Eng |
| Redis | **ElastiCache (Valkey/Redis 7)** | Upstash (serverless, cheap at low traffic) | M0 | Eng |
| RabbitMQ | **CloudAMQP** to start → Amazon MQ at scale | Amazon MQ from day one | M2 (worker jobs) | Eng |
| Object storage + CDN | **S3 + CloudFront** | Cloudflare R2 + CDN (no egress fees) | M1 (avatars) | Eng |
| Image processing | **`sharp` in our worker** | Cloudflare Images / imgix | M2 | Eng |
| Transactional email | **Amazon SES** | Resend, Postmark | M1 | Eng + Ops |
| Payments: collections | **Paystack** | Flutterwave (second adapter) | M6 | Business + Eng |
| Payments: international readers | **Stripe** (if it can serve our entity) | Flutterwave international cards | after M7 | Business |
| Payouts to creators | **Paystack Transfers** | Flutterwave Transfers | M7 | Business + Eng |
| Bank account name check | **Paystack Resolve Account** | Flutterwave account resolve | M7 | Eng |
| Creator KYC (BVN/NIN) | **Smile ID** | Dojah, Prembly (Identitypass) | M7 | Business + Legal |
| SMS / phone OTP | **Termii** | Twilio Verify | Post-MVP (sign-in methods) | Business |
| Push notifications | **Expo Push Service** (FCM + APNs underneath) | Direct FCM/APNs, OneSignal | M8 | Eng |
| Mobile builds and updates | **Expo EAS** (Build, Submit, Update) | Local builds + Fastlane | M8 | Eng |
| Error tracking | **Sentry** (API, web, mobile) | Bugsnag | M0 | Eng |
| Logs, metrics, traces | **Grafana Cloud** (OpenTelemetry) | CloudWatch + X-Ray | M0 staging | Eng |
| Product analytics | **PostHog** (EU cloud) | Amplitude, Mixpanel | M3 (reader funnels) | Product |
| Feature flags | **PostHog** (same tool) | LaunchDarkly, Unleash | M5 | Product |
| Search | **Postgres full-text search** (built in) | Meilisearch Cloud, OpenSearch | Phase 4 | Eng |
| Content moderation help | **An LLM text classifier** (provider to choose) for text triage + **Amazon Rekognition** for images | OpenAI Moderation, Hive | M5 | Trust & Safety |
| DNS + edge security | **Cloudflare** (DNS, WAF, bot protection) | Route 53 + AWS WAF | M0 staging | Eng |
| Secrets | **AWS Secrets Manager** | Doppler | M0 staging | Eng |
| CI/CD | **GitHub Actions** (+ ECR) | — | M0 | Eng |
| Infrastructure as code | **Terraform** | AWS CDK | M0 staging | Eng |

## Notes and reasoning

### Hosting and data

- **Region.** Lagos has CloudFront edge locations, so static media and the web app are served close to readers whatever region we pick. For the origin (API + database), London/Ireland typically give lower latency to Lagos than Cape Town over the West African submarine cables, and every AWS service we need exists there. *Verify* with a latency test from a Lagos 4G connection before choosing. The Nigeria Data Protection Act 2023 allows transfers abroad when there are adequate safeguards. Legal should confirm that, along with the GDPR position, before launch.
- **Web on Vercel.** It gives the fastest start for Next.js (previews per PR, image optimisation, edge caching). If cost or data-residency becomes an issue, `next build` already outputs `standalone`, so the same app runs on ECS.
- **RabbitMQ on CloudAMQP first.** The smallest Amazon MQ broker costs a fixed amount per month whether or not we use it. CloudAMQP has small dedicated plans in AWS regions. Our code only needs an AMQP URL, so moving to Amazon MQ later is a config change.
- **Redis.** Upstash is cheaper while traffic is low, but its per-request pricing gets expensive with feed caches and rate limits. ElastiCache is the default once we're in AWS.

### Money (most important to confirm)

- **Paystack first.** It's the most widely used NGN collection provider and covers cards, bank transfer, USSD and Pay with Bank, with transfers to Nigerian banks and an account-name resolve endpoint, which together give us collections and payouts from one provider. **Flutterwave** is the second adapter for redundancy and better pan-African reach. Both sit behind `PaymentProvider`.
- Fill in the "Payment provider checks" list in BUILD_PLAN §1 with Paystack's answers before M6 starts: fees, settlement time, transfer limits, webhook signing (Paystack signs with HMAC-SHA512 of the body using the secret key; *verify*), refunds and chargebacks, and KYC tiers.
- **KYC.** Payout providers and regulation will require creator identity checks (BVN or NIN) before withdrawals. Smile ID is the most established in Nigeria; Dojah and Prembly are cheaper. We need legal's view on what level of check applies to us.

### Communication

- **Email via SES.** It's the cheapest option and runs in the same AWS account. The account starts in sandbox mode, so request production access early (it takes days). If deliverability to Gmail/Yahoo becomes a problem, Postmark or Resend are straightforward swaps behind `MailerPort`. Locally we use Mailpit (`http://localhost:8025`).
- **SMS via Termii.** Nigerian carriers filter promotional SMS to numbers on the do-not-disturb (DND) list. Termii's DND-exempt transactional route is built for OTPs. Twilio works but costs more per message in Nigeria. This is only needed when phone sign-in arrives (PRD open decision #3).
- **Push via Expo.** We already store `expo_token`. Expo's push service sends through FCM and APNs for free. We still need an Apple Developer account ($99/year) and a Firebase project.

### Quality and operations

- **Sentry** covers NestJS, Next.js and React Native with one account, and source maps upload from CI.
- **Grafana Cloud** takes our pino logs and OpenTelemetry traces and metrics. Its free tier is enough for staging. CloudWatch is the fallback if we want everything in AWS.
- **PostHog** handles reader funnels (open → last free segment → paywall → unlock) and feature flags in one tool, with an EU-hosted option. Our own `analytics_events` table stays the source of truth for creator stats and payouts.
- **Moderation.** User reports stay the main signal. Automated text triage (an LLM classifier) and image checks (Rekognition) only flag content into the admin queue. They never act on their own.

## Accounts to open now (needed by M1–M2)

1. AWS organisation with separate `staging` and `prod` accounts.
2. GitHub organisation and repository, plus Actions.
3. Sentry and Grafana Cloud (free tiers).
4. Domain and Cloudflare.
5. SES production-access request.
6. Paystack business account (test keys are available immediately; going live needs business documents, so start early).

## Decisions needed from you

1. Region: London/Ireland or Cape Town (after a latency test)?
2. Email: SES (cheapest) or Resend/Postmark (simpler, better deliverability tooling)?
3. RabbitMQ: CloudAMQP to start, or Amazon MQ from day one?
4. Web: Vercel or self-hosted on ECS?
5. KYC: Smile ID, Dojah or Prembly (depends on quotes and legal guidance)?

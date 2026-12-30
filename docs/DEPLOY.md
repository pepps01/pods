# Deploying Pods on free plans

A free, public test deployment with as few services as possible. Real payments stay in Paystack **test mode**. For production on AWS, see [infra/terraform](../infra/terraform).

| Part | Host (free plan) |
|---|---|
| Web app (`frontend/`) | **Vercel** Hobby |
| API + worker (`backend/`) | **Render** free web service (Docker), one instance |
| PostgreSQL | **Supabase**, its own `pods` database |
| Image storage | **Supabase Storage** (S3 protocol) |
| Email | **Amazon SES** (or Brevo's free plan), both sent over HTTPS |
| Payments | **Paystack** test mode |
| Redis, RabbitMQ | Not used: in-process fallbacks (see below) |

Free plans change: check each provider's current limits before relying on them.

## How the free setup differs from production

- **One process does everything.** `RUN_WORKER_IN_API=true` runs the worker inside the API. With `REDIS_URL` and `RABBITMQ_URL` unset, rate limits and token revocation live in memory and events go through an in-process bus. This is only correct for **one instance**: set both URLs before scaling out. Events in flight during a restart are lost (for example a notification that was about to be created).
- **Migrations run at start** (`MIGRATE_ON_START=true`): `node dist/db/migrate.js`, then the category seed. Both are safe to repeat.
- **The API sleeps.** Render's free plan stops it after about 15 minutes without traffic; the next request waits up to a minute. While it sleeps, scheduled stories, earnings clearing and payouts wait. A free uptime pinger (cron-job.org or UptimeRobot, every 10 minutes on `/api/v1/health`) keeps it awake; one always-on service fits in Render's monthly free hours.
- **Supabase pauses idle free projects** after about a week. The Vercel cron in `frontend/vercel.json` calls `/api/v1/health` once a day, which touches the database.
- **Vercel Hobby is for non-commercial use.**

## Supabase

Pods uses its **own database** inside your Supabase project, never the default `postgres` database. That keeps it apart from your other app, and keeps its tables out of Supabase's auto-generated Data API (Pods does not use row-level security; its API does the access checks).

1. SQL editor (on the default database): `create database pods;`
2. **Database URL.** Connect → **Session pooler** (IPv4; Render cannot reach the IPv6 direct address). Replace the database name at the end with `pods`:
   `postgres://postgres.<ref>:<password>@aws-0-<region>.pooler.supabase.com:5432/pods` → `DATABASE_URL`. URL-encode special characters in the password.
3. **Storage.** Storage → create bucket `pods-media-public` (**Public**) and `pods-media-private` (private), file size limit 5 MB.
   Storage → Settings → **S3 Connection**: enable it, copy the endpoint (`https://<ref>.storage.supabase.co/storage/v1/s3`) and region, and create an access key.
   → `S3_ENDPOINT`, `S3_REGION`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`
   → `MEDIA_CDN_URL` = `https://<ref>.supabase.co/storage/v1/object/public/pods-media-public`

## Email

Render's free plan blocks outbound SMTP (ports 25, 465 and 587), so SMTP providers such as
Gmail cannot be used there. Use an HTTPS API instead.

**Amazon SES** (`MAIL_DRIVER=ses`):

1. SES console (pick a region, e.g. eu-west-1) → **Identities → Create identity**: verify the
   sender email address (or a domain, which also lands less mail in spam).
2. New accounts start in the **sandbox**: mail only reaches verified addresses, 200 a day.
   Request production access (**Account dashboard → Request production access**) before launch.
3. IAM → create a user with only `ses:SendEmail` and `ses:SendRawEmail`, then an access key.
4. On Render set `MAIL_DRIVER=ses`, `SES_REGION`, `SES_ACCESS_KEY_ID`, `SES_SECRET_ACCESS_KEY`,
   and `MAIL_FROM=Pods <verified-address>`.

**Brevo** (`MAIL_DRIVER=brevo`):

1. Sign up at brevo.com, then **Senders, domains & dedicated IPs → Senders → Add a sender**
   and verify the address you will send from (any inbox you own, e.g. Gmail).
2. **SMTP & API → API keys → Generate a new API key**.
3. On Render set `MAIL_DRIVER=brevo`, `BREVO_API_KEY=<key>`, `MAIL_FROM=Pods <that-address>`.

Until then, `MAIL_DRIVER=log` writes each email (including its verify or reset link) to the
service log instead of sending it. Without your own domain, some mail lands in spam.

## Paystack

Optional: without a key, set `PAYMENT_PROVIDER=none` and the site runs with tips, paid stories and payouts switched off. To turn them on: Settings → API Keys & Webhooks → copy the **test** secret key (`sk_test_…`) → `PAYSTACK_SECRET_KEY`. After the API is live, set the test webhook URL to `https://<api-host>/api/v1/webhooks/paystack`.

## Render (API)

New → **Blueprint** → this repo. [render.yaml](../render.yaml) creates `pods-api`; fill in the values it asks for (`WEB_ORIGIN` can be `https://example.com` until the web app exists). `JWT_SECRET` is generated. When live, `https://<api-host>/api/v1/health` returns `{"status":"ok", …}`.

## Vercel (web)

Import the repo with **Root Directory** `frontend` ([frontend/vercel.json](../frontend/vercel.json) builds the shared packages first). Environment variables:

- `API_URL` = `https://<api-host>/api/v1`
- `SITE_URL` = `https://<project>.vercel.app`
- `ENABLE_EXPERIMENTAL_COREPACK` = `1`

The browser only calls the web app's own `/api/v1/…`, which Next.js forwards to `API_URL`, so sign-in cookies stay first-party on the Vercel domain.

Then set Render's `WEB_ORIGIN` to the Vercel URL.

## First admin

From your computer, against the Supabase `pods` database:

```sh
cd backend
DATABASE_URL="<pods database url>" ADMIN_PASSWORD="<strong password>" pnpm admin:create --email you@example.com --username you --name "Your Name"
```

## Check it works

- [ ] `/api/v1/health` → `ok`
- [ ] Sign up; the confirmation email arrives (check spam)
- [ ] Upload an avatar (Supabase Storage)
- [ ] Publish a story; another account follows you and you get a notification (in-process bus)
- [ ] Unlock a paid story with a Paystack test card

## Mobile app against this API

Set `EXPO_PUBLIC_API_URL=https://<api-host>/api/v1`.

## Redeploying

Both hosts deploy on every push to `main`; migrations apply when the API starts.

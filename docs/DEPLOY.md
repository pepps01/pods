# Deploying Pods on free plans

A free, public test deployment: everything runs on free plans, and real payments stay in Paystack **test mode**. For production on AWS, see [infra/terraform](../infra/terraform).

| Part | Host (free plan) | What you get from it |
|---|---|---|
| Web app (`frontend/`) | **Vercel** Hobby | `https://<project>.vercel.app` |
| API + worker (`backend/`) | **Render** free web service, Docker | `https://pods-api.onrender.com` (or similar) |
| PostgreSQL | **Neon** | `DATABASE_URL` |
| Redis | **Upstash** | `REDIS_URL` (`rediss://…`) |
| RabbitMQ | **CloudAMQP** "Little Lemur" | `RABBITMQ_URL` (`amqps://…`) |
| Image storage | **Cloudflare R2** | two buckets + an API token |
| Email | **Brevo** (SMTP) | `SMTP_URL` + a verified sender |
| Payments | **Paystack** test mode | `sk_test_…` key |

Free plans change: check each provider's current limits before relying on them.

## What to expect from free plans

- **The API sleeps.** Render's free plan stops the service after about 15 minutes without traffic; the next request takes up to a minute while it starts again. While it sleeps, the worker sleeps too: scheduled stories publish, earnings clear and payouts go out once it wakes.
- **The worker runs inside the API** (`RUN_WORKER_IN_API=true`), because the free plan has one service. On AWS they run separately.
- **Migrations run when the API starts** (`MIGRATE_ON_START=true`): `node dist/db/migrate.js` then the category seed, both safe to repeat.
- **Payments are test mode only.** The fake checkout is refused when `NODE_ENV=production`, so a Paystack test key is required.
- **Vercel Hobby is for personal, non-commercial projects.** Move to a paid plan before launching commercially.

## 1. Create the services and collect the values

Keep these values somewhere safe; they are secrets.

1. **Neon** (neon.tech): create a project in a region near your Render region (Frankfurt → `eu-central-1`). Copy the **direct** (not pooled) connection string; it ends with `?sslmode=require`. → `DATABASE_URL`
2. **Upstash** (upstash.com): create a Redis database (region near Frankfurt). Copy the `rediss://default:<password>@<host>:6379` URL. → `REDIS_URL`
3. **CloudAMQP** (cloudamqp.com): create a free "Little Lemur" instance, ideally in an EU region. Copy the AMQP URL (`amqps://…`). → `RABBITMQ_URL`
4. **Cloudflare R2** (dash.cloudflare.com → R2; Cloudflare asks for a payment method to turn R2 on, the free allowance is not charged):
   - Create buckets `pods-media-public` and `pods-media-private`.
   - On `pods-media-public` → Settings → **Public Development URL** → Enable. Copy it (`https://pub-….r2.dev`). → `MEDIA_CDN_URL`
   - R2 → **Manage API tokens** → Create a token with **Object Read & Write** on both buckets. Copy the Access Key ID, Secret Access Key and the S3 endpoint (`https://<account-id>.r2.cloudflarestorage.com`). → `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, `S3_ENDPOINT`
   - CORS (browsers upload straight to R2): on **both** buckets → Settings → CORS policy, paste the policy below once you know your Vercel URL (step 3).
5. **Brevo** (brevo.com): verify a sender email address (Senders & IP → Senders). Under SMTP & API → SMTP, copy the login and create an SMTP key. Build `smtp://<login>:<smtp-key>@smtp-relay.brevo.com:587`, URL-encoding any `@` or `:` in the login or key (`@` → `%40`). → `SMTP_URL`. Use the verified address for `MAIL_FROM`, e.g. `Pods <you@example.com>`.
6. **Paystack** (paystack.com): Settings → API Keys & Webhooks → copy the **test** secret key (`sk_test_…`). → `PAYSTACK_SECRET_KEY`

R2 CORS policy (replace the origin with your Vercel URL):

```json
[
  {
    "AllowedOrigins": ["https://<project>.vercel.app"],
    "AllowedMethods": ["PUT", "GET"],
    "AllowedHeaders": ["content-type", "content-length"],
    "MaxAgeSeconds": 3600
  }
]
```

## 2. Deploy the API on Render

1. render.com → **New → Blueprint** → connect GitHub and pick the `pods` repo. Render reads [render.yaml](../render.yaml) and creates the `pods-api` web service on the free plan.
2. Fill in the values it asks for: `WEB_ORIGIN` (put `https://example.com` for now and fix it after step 3), `DATABASE_URL`, `REDIS_URL`, `RABBITMQ_URL`, `S3_ENDPOINT`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, `MEDIA_CDN_URL`, `SMTP_URL`, `MAIL_FROM`, `PAYSTACK_SECRET_KEY`. `JWT_SECRET` is generated for you.
3. Deploy. The first build takes a few minutes. When it is live, open `https://<api-host>/api/v1/health`: it should return `{"status":"ok", …}` with database, redis and queue all `up`.

## 3. Deploy the web app on Vercel

1. vercel.com → **Add New → Project** → import the `pods` repo.
2. **Root Directory:** `frontend`. Vercel picks up [frontend/vercel.json](../frontend/vercel.json), which installs the whole workspace and builds the shared packages first.
3. **Environment variables:**
   - `API_URL` = `https://<api-host>/api/v1`
   - `SITE_URL` = `https://<project>.vercel.app` (fill in after the first deploy if you don't know it yet, then redeploy)
   - `ENABLE_EXPERIMENTAL_COREPACK` = `1` (so Vercel uses the pnpm version pinned in `package.json`)
4. Deploy.

The browser only ever calls the web app's own `/api/v1/…`; Next.js forwards those calls to `API_URL`. Sign-in cookies therefore stay on the Vercel domain and no cross-site cookie setup is needed.

## 4. Connect the pieces

1. Render → `pods-api` → Environment: set `WEB_ORIGIN` to the Vercel URL. Save (it redeploys).
2. Cloudflare R2: add the CORS policy above to both buckets, with the Vercel URL.
3. Paystack → Settings → API Keys & Webhooks: set the **test** webhook URL to `https://<api-host>/api/v1/webhooks/paystack`.
4. Create the first admin from your computer, against the Neon database:

   ```sh
   cd backend
   DATABASE_URL="<neon url>" ADMIN_PASSWORD="<a strong password>" pnpm admin:create --email you@example.com --username you --name "Your Name"
   ```

   (PowerShell: `$env:DATABASE_URL="…"; $env:ADMIN_PASSWORD="…"; pnpm admin:create …`.) Sign in on the Vercel URL and open `/admin`.

## 5. Check it works

- [ ] `https://<api-host>/api/v1/health` → `ok`
- [ ] Sign up on the web app; the confirmation email arrives (check spam)
- [ ] Upload an avatar (tests R2 and CORS)
- [ ] Publish a story and open it from Home
- [ ] Unlock a paid story with a Paystack test card; it unlocks and the writer's pending balance goes up

## Mobile app against this API

Set `EXPO_PUBLIC_API_URL=https://<api-host>/api/v1` when starting or building the Expo app.

## Redeploying

Both hosts deploy on every push to `main`. Database migrations apply automatically when the API starts.

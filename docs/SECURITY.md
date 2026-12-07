# Pods security review (M9)

Reviewed on 2026-12-07 against the code at that date: the API (NestJS), web (Next.js), the
mobile app (Expo) and the money flows. This is a code review. A penetration test by an outside
firm is still needed before launch (see "Open items").

## How access works

| Concern | How it is handled | Where |
| --- | --- | --- |
| Passwords | argon2id; a dummy hash is checked for unknown emails so timing does not reveal accounts | `platform/auth/password.ts`, `auth.service.ts` |
| Sessions | 15-minute access JWT plus a 30-day rotating refresh token. Only a SHA-256 of the refresh token is stored. Reusing a rotated token revokes the whole family | `auth.service.ts`, `refresh_tokens` |
| Sign-out everywhere | Refresh tokens revoked and access tokens refused through a Redis revocation mark (password reset or change, role change, suspension, account deletion) | `token-revocation.service.ts` |
| Web tokens | httpOnly cookies, `SameSite=Lax`, `Secure` in production | `platform/auth/session-cookies.ts` |
| CSRF | Cookie-authenticated writes must carry the web `Origin`; JSON bodies force a CORS preflight; CORS allows only `WEB_ORIGIN` | `auth.guard.ts`, `main.ts` |
| Roles | `@Auth(...roles)` on every non-public route; the role is checked from the token, and a role change revokes old tokens | `auth.guard.ts` |
| Ownership | Services load the row and compare the owner; someone else's story or upload looks missing (404), so ids cannot be probed | `stories.service.ts`, `media.service.ts`, `analytics.service.ts` |
| One-time email links | 32 random bytes, SHA-256 stored, single use (atomic `used_at` update), 48 h for email, 1 h for password reset; a new link voids older ones | `account.service.ts`, `account_tokens` |
| Account enumeration | Forgot-password always answers 202; login gives one message for both cases. Sign-up does say "email taken" (accepted: needed for a usable form, and rate-limited) | `account.service.ts` |

## Paid content and money

- Locked segment text and images never leave the server: the reader endpoint drops the body and
  only signs image links for segments the caller may see. Segment images sit in a private bucket
  with 15-minute signed links. Covers and avatars are public on purpose.
- Webhooks are verified by HMAC-SHA512 on the raw body before anything is read, and stored once
  per provider event id, so replays do nothing.
- A charge is only fulfilled after the server checks the amount and currency it expected.
- All money moves through a double-entry ledger; every transaction must balance or nothing is
  written. A nightly reconciliation compares cached balances with the ledger and flags drift.
- Withdrawals lock the creator's wallet row, allow one in flight and use idempotent transfer
  references. The bank account name is checked with the provider when the account is saved.
- Refunds (admin only, audited, reason required) reverse the sale in the same transaction and
  refuse when the writer has already withdrawn the money.

## Uploads

- The API never receives image bytes. It hands out a 5-minute presigned PUT for one key.
- **Fixed in this review:** the declared size is now signed into the URL (`Content-Length`), so
  the 5 MB limit cannot be bypassed by uploading a larger file to a valid URL.
- Only JPEG, PNG and WebP content types can be requested; the object is stored with that type,
  so it is never served as HTML. Keys contain a fresh UUIDv7 and cannot be guessed.
- An upload can only be attached by its owner, to the right place (avatar, cover, segment),
  and only after the file exists in storage.

## Headers and transport

**Added in this review:** every API response carries `X-Content-Type-Options: nosniff`,
`X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, a
`Permissions-Policy`, HSTS in production, and `Content-Security-Policy: default-src 'none'` on
JSON. Covered by `src/modules/__tests__/http.test.ts`.

## Rate limits

Sliding windows in Redis, per IP and per account:

| Action | Limit |
| --- | --- |
| Sign-up | 10 per IP per hour |
| Sign-in | 50 per IP and 10 per email per 15 min |
| Forgot password | 10 per IP and 3 per email per hour |
| Resend verification | 3 per hour |
| Change password / delete account | 5 per 15 min |
| Data export | 5 per hour |
| Uploads | 60 per hour |
| Checkout | 10 per 10 min |
| Bank account lookup | 20 per 10 min |
| Withdrawals | 5 per hour |
| Comments | 10 per minute |
| Reports | 20 per hour |
| Analytics events | 600 batches per IP and 120 per reader per minute |

Likes, bookmarks and follows are not limited: they are idempotent toggles, and their
notifications are de-duplicated (one per actor and story per day).

## Personal data (NDPR)

- `GET /me/export` returns everything held about the person as JSON.
- `DELETE /me` (password required) removes the profile, stories, follows, likes, bookmarks,
  reading history, notifications, push tokens and payout account. Comments are kept as
  "deleted". Payment and ledger rows stay for legal retention but point at an anonymised user
  whose email and username are freed. Creators must withdraw their balance first.
- Logs redact `authorization` and `cookie` headers. Push tokens are removed when Expo reports
  them invalid.

## Open items (not fixed in code)

1. **KYC for creators** before payouts (PRD open question 4; vendor not chosen).
2. **Penetration test** by an outside firm before launch, including the Paystack flows with live
   test keys.
3. **Malware/content scanning of uploads** (for example an S3 event to a scanning Lambda).
   Images are not re-encoded today, so EXIF location data in photos is kept; strip it in the
   same Lambda.
4. **WAF and bot protection** in front of the API (AWS WAF managed rules) once deployed.
5. **Secrets**: production keys must come from Secrets Manager; the dev fake payment provider is
   refused at boot in production.
6. **Dependency scanning** (Dependabot or `pnpm audit` in CI).

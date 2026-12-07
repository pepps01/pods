# Pods — Product Requirements

**Status:** Draft v1 · 29 Nov 2026
**Designs:** Pods design canvas (mobile and web screens, design tokens in `packages/tokens`)

## 1. Summary

Pods is a mobile-first social storytelling platform. Writers publish stories as a sequence of short screens ("segments"), and readers move through them with a tap, just as they would through a WhatsApp Status or Instagram Story. Readers follow writers, engage with stories, and pay for stories or episodes. Writers build an audience and earn.

**Product principle:** reading should be as easy as viewing a status. Anything that makes Pods feel like a blog, a newsletter tool or a publishing CMS is out of scope.

## 2. Problem

- People already read in a story format all day, on social apps that weren't built for writing.
- Long-form platforms ask readers to commit to a wall of text and ask writers to learn publishing tools.
- Writers in Nigeria and across Africa have few simple ways to get paid in local currency for short fiction, serials and essays.

## 3. Users

| Role | Wants | Notes |
|---|---|---|
| **Reader** | Find a good story fast, read it in short bursts, come back where they stopped. | Default role for every account. |
| **Creator** | Publish quickly, grow followers, earn from paid episodes and tips. | Any reader can turn on creator mode. It's the same account, with no second sign-up. |
| **Admin** | Keep the platform safe and payments correct. | Internal staff only. |

## 4. Goals and success measures

| Goal | Measure (first 90 days after launch) |
|---|---|
| Reading feels effortless | ≥ 60% of opened stories reach the last free segment |
| Readers come back | ≥ 30% of weekly readers return the following week |
| Writing is simple | Median time from "Create" to "Publish" under 5 minutes for a pasted story |
| Creators earn | ≥ 10% of active creators receive at least one payment per month |

The targets are starting assumptions to be set properly once we have baseline data.

## 5. Scope by phase

### Phase 1: Core experience (MVP)

**Accounts and profiles**
- Sign up and sign in with email + password, with email verification and password reset.
- A profile with name, @username, avatar and bio.
- A "Become a creator" switch that turns on creator profile fields and creator tools.

**Story creation**
- Write or paste a story into one text box.
- The story is split automatically into segments at paragraph and sentence boundaries, aiming at about 220 characters per segment. Writers can change the target.
- Writers can edit segments, merge a segment with the next one, add a split, reorder segments, and add an image or link to a segment.
- Writers can set a title, cover colour (or uploaded image), category and tags.
- Drafts auto-save. Writers can preview in the real reader before publishing.
- Writers can publish now or schedule a date and time.
- Writers can edit a published story. Readers' saved positions survive the edit (see §7).

**Story reader**, the most important screen
- Full screen, one segment at a time, with one progress bar per segment along the top.
- Tap right or swipe left to go forward. Tap left or swipe right to go back. Press and hold, or the pause button, to pause.
- Segments advance automatically, with a duration based on segment length. Readers can turn auto-advance off in settings.
- Reading position is saved for every segment, and readers resume where they stopped, on any device.
- The creator's name and a Follow button are always visible, with a close button that returns to the previous screen.
- At the end: the next episode (if any), related stories, and "Read again".
- Comfortable typography (Lato, 24/36 px on phones), a dark reading background, and support for the system's reduced-motion setting.

**Discovery**
- **Home:** the ring of followed creators with new stories, then Following / For you / Trending tabs, "Continue reading", and story cards.
- **Explore:** search (stories, creators, tags), categories, Trending, featured writers and curated collections.
- **Follow and unfollow** creators.

### Phase 2: Social

- Like a story, comment on it, and reply to a comment (replies go one level deep).
- Bookmark stories. The Library has Reading, Saved and History tabs.
- Share a story externally through a public link that opens in the web reader and shows preview cards on WhatsApp, X and Instagram.
- In-app notifications for new stories from followed creators, likes, comments, replies and new followers. Push notifications come with the mobile app.
- Full creator profile pages with stories, series, follower count and total reads.
- Report a story, comment or user.

### Phase 3: Monetisation

- **Paid stories:** the whole story is locked behind a one-time unlock.
- **Free preview, then paid:** the first N segments are free, and the rest unlock with a purchase. Paid episodes in a series work the same way.
- **Tips:** readers can send a tip at the end of a story or from a profile.
- **Payments** in NGN first through a local provider, behind a provider-agnostic interface (see the build plan).
- **Creator wallet:** available, pending and total balances, backed by a double-entry ledger.
- **Earnings dashboard:** totals, earnings per story, transactions, and withdrawal history.
- **Withdrawals** to a verified bank account.
- **Subscriptions** are designed for now but built later.

### Phase 4: Growth

- Better trending and personalised recommendations.
- Featured creators and promoted (paid) stories.
- Deeper creator analytics: the share of readers who finish, drop-off per segment, and the conversion rate from free to paid.
- Audio stories and other media formats.
- Direct messages.

### Out of scope

Newsletters, email delivery, long single-page article layouts, custom domains, website builders, and multi-author publication management.

## 6. Key user journeys

1. **First read.** A user lands from a shared link, the story opens in the web reader with no account needed, they finish the free segments, and they see a prompt to sign up to follow the writer or keep their place.
2. **Daily reading.** A user opens the app, sees new rings on Home, reads a story, it moves on to the next, they like it, and they close the app partway through. Later, "Continue reading" puts them back on the same segment.
3. **Publishing.** A creator pastes a story, it's split automatically, they adjust two segments, preview it, choose "free preview, then paid · ₦200" and publish. Followers are notified.
4. **Buying.** A reader reaches the locked segment, taps "Unlock for ₦200" and pays through the provider's checkout. After the webhook confirms the payment, the story unlocks right away and stays in their Library.
5. **Getting paid.** A creator opens Earnings, sees that pending funds have cleared, and withdraws to their bank, then follows the withdrawal from requested to completed.
6. **Moderation.** A reader reports a story. An admin reviews it in the queue, hides the story, and the creator is notified with the reason.

## 7. Product rules

- **Segment limits:** 1–1,200 characters each, and 1–200 segments per story. A segment may hold one image.
- **Edits after publishing:** each segment keeps a stable ID, so a reader's saved position stays on the segment they were reading. If that segment was deleted, the reader resumes at the nearest earlier one.
- **Paid content is enforced by the server.** Locked segment text and media are never sent to a device without a valid entitlement. Media uses short-lived signed URLs.
- **Purchases are permanent.** Editing or unpublishing a story doesn't take it back from people who bought it. A removal by moderation leads to a refund review.
- **Money** is stored in integer minor units (kobo) with a currency code. Balances are always calculated from the ledger.
- **Pending period:** creator earnings are pending for [N] days before they become available to withdraw. This allows for refunds and disputes.
- **Platform fee:** the platform keeps [X]% of each sale, and the creator receives the rest after payment-provider fees.
- **Minimum withdrawal:** [₦ amount].

## 8. Non-functional requirements

- **Performance:** the first segment appears in under 1.5 seconds on a mid-range Android phone over 4G. Moving to the next segment takes under 100 ms, because the next three segments are fetched in advance.
- **Data use:** the reader works well on weak connections. Text loads first and images load lazily at a size suited to the screen.
- **Accessibility:** WCAG 2.2 AA contrast, 44 px touch targets, screen-reader labels on every reader control, and all reader actions available from the keyboard on the web.
- **Security:** OWASP ASVS Level 2 as a baseline, rate limits on auth and payment endpoints, and verified webhook signatures.
- **Privacy:** compliance with the Nigeria Data Protection Act 2023 and GDPR. Users can export and delete their data.

## 9. Open decisions

| # | Decision | Recommendation |
|---|---|---|
| 1 | First payment provider | Paystack for NGN collections and bank payouts, with Flutterwave second. Confirm what each supports before integrating (see the build plan). |
| 2 | Platform fee [X]%, pending period [N] days, minimum withdrawal | Business decision. Needed before Phase 3. |
| 3 | Sign-in methods | Email + password for the MVP, then Google and phone OTP. |
| 4 | Creator identity checks (KYC) before withdrawals | Required by the provider and regulation. Confirm with legal and the provider. |
| 5 | Web first or mobile first | Ship the mobile-first web app first, then the React Native (Expo) app on the same API (see the build plan). |

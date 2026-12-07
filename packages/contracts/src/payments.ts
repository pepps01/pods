import { z } from 'zod';

// ── Money ───────────────────────────────────────────────────────────────
/** Minor units (kobo) as a string of digits, so amounts never pass through a JS float. */
export const MinorAmount = z.string().regex(/^\d{1,12}$/, 'A whole amount in kobo');
export type MinorAmount = z.infer<typeof MinorAmount>;

export const CURRENCY = 'NGN';
/** ₦50 to ₦50,000 per story. */
export const STORY_PRICE_MIN_MINOR = 5_000n;
export const STORY_PRICE_MAX_MINOR = 5_000_000n;
/** ₦100 to ₦100,000 per tip. */
export const TIP_MIN_MINOR = 10_000n;
export const TIP_MAX_MINOR = 10_000_000n;
export const TIP_PRESETS_MINOR = ['20000', '50000', '100000', '200000'] as const;
export const TIP_MESSAGE_MAX = 140;

const inRange = (min: bigint, max: bigint, label: string) =>
  MinorAmount.refine((v) => BigInt(v) >= min && BigInt(v) <= max, {
    message: `${label} must be between ${formatMoney(min.toString())} and ${formatMoney(max.toString())}`,
  });

/** "₦200" or "₦1,250.50". */
export function formatMoney(minor: string, currency = CURRENCY): string {
  const v = BigInt(minor);
  const whole = v / 100n;
  const kobo = v % 100n;
  const sign = currency === 'NGN' ? '₦' : `${currency} `;
  const grouped = whole.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return kobo === 0n ? `${sign}${grouped}` : `${sign}${grouped}.${kobo.toString().padStart(2, '0')}`;
}

/** "200" or "1250.5" (naira, as typed) → minor units, or null if it is not a valid amount. */
export function nairaToMinor(input: string): string | null {
  const m = /^\s*(\d{1,10})(?:\.(\d{1,2}))?\s*$/.exec(input.replace(/,/g, ''));
  if (!m) return null;
  return (BigInt(m[1]!) * 100n + BigInt((m[2] ?? '').padEnd(2, '0') || '0')).toString();
}

// ── Story pricing ───────────────────────────────────────────────────────
/** `preview` = the first `freeSegments` are free, the rest unlock with one purchase. */
export const StoryAccess = z.enum(['free', 'paid', 'preview']);
export type StoryAccess = z.infer<typeof StoryAccess>;

export const StoryPrice = inRange(STORY_PRICE_MIN_MINOR, STORY_PRICE_MAX_MINOR, 'The price');

export const StoryPricingInput = z.discriminatedUnion('access', [
  z.object({ access: z.literal('free') }),
  z.object({ access: z.literal('paid'), priceMinor: StoryPrice }),
  z.object({
    access: z.literal('preview'),
    priceMinor: StoryPrice,
    freeSegments: z.number().int().min(1, 'Keep at least one segment free').max(199),
  }),
]);
export type StoryPricingInput = z.infer<typeof StoryPricingInput>;

export const StoryPricing = z.object({
  access: StoryAccess,
  priceMinor: MinorAmount.nullable(),
  currency: z.string().length(3),
  /** Free segments before the paywall: 0 for paid stories, every segment for free ones. */
  freeSegments: z.number().int(),
});
export type StoryPricing = z.infer<typeof StoryPricing>;

// ── Checkout ────────────────────────────────────────────────────────────
/** `app`: after paying, the web return page hands the payer back to the mobile app. */
const ReturnTo = z.enum(['web', 'app']).default('web');

export const CheckoutCreate = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('purchase'), storyId: z.uuid(), returnTo: ReturnTo }),
  z.object({
    kind: z.literal('tip'),
    creatorId: z.uuid(),
    /** The story the tip was sent from, if any. */
    storyId: z.uuid().optional(),
    amountMinor: inRange(TIP_MIN_MINOR, TIP_MAX_MINOR, 'A tip'),
    message: z.string().trim().max(TIP_MESSAGE_MAX).optional(),
    returnTo: ReturnTo,
  }),
]);
export type CheckoutCreate = z.input<typeof CheckoutCreate>;

export const CheckoutResponse = z.object({
  reference: z.string(),
  /** Open this in a browser; the provider sends the reader back to `/payments/return`. */
  authorizationUrl: z.url(),
});
export type CheckoutResponse = z.infer<typeof CheckoutResponse>;

export const PaymentKind = z.enum(['purchase', 'tip']);
export type PaymentKind = z.infer<typeof PaymentKind>;

export const PaymentStatus = z.enum(['initiated', 'succeeded', 'failed', 'refunded']);
export type PaymentStatus = z.infer<typeof PaymentStatus>;

/** GET /payments/:reference. Asks the provider when still `initiated`. */
export const PaymentResult = z.object({
  reference: z.string(),
  kind: PaymentKind,
  status: PaymentStatus,
  amountMinor: MinorAmount,
  currency: z.string().length(3),
  story: z.object({ id: z.uuid(), slug: z.string().nullable(), title: z.string() }).nullable(),
  creator: z.object({ id: z.uuid(), username: z.string(), displayName: z.string() }),
});
export type PaymentResult = z.infer<typeof PaymentResult>;

/** Dev-only fake checkout page (PAYMENT_PROVIDER=fake). */
export const FakeCheckoutOutcome = z.object({ outcome: z.enum(['success', 'failed']) });
export type FakeCheckoutOutcome = z.infer<typeof FakeCheckoutOutcome>;

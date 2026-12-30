import { z } from 'zod';

const bool = z
  .enum(['true', 'false'])
  .default('false')
  .transform((v) => v === 'true');

/** Empty means unset, so a host's blank variable does not count as a URL. */
const optionalUrl = z
  .string()
  .optional()
  .transform((v) => (v?.trim() ? v.trim() : undefined));

/** All configuration comes from the environment and is validated once at boot. */
export const EnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().default(4000),
  WEB_ORIGIN: z.string().default('http://localhost:3000'),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace']).default('info'),
  APP_VERSION: z.string().default('dev'),
  /**
   * Also start the worker (queue consumers and scheduled jobs) inside the API process.
   * For single-service hosts such as free tiers; normally the worker runs on its own.
   */
  RUN_WORKER_IN_API: bool,

  JWT_SECRET: z.string().min(32, 'JWT_SECRET must be at least 32 characters'),
  ACCESS_TOKEN_TTL_SECONDS: z.coerce.number().int().default(900),
  REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().default(30),
  COOKIE_SECURE: bool,
  /** Set in production when web and API are on sibling subdomains, e.g. `.pods.ng`. */
  COOKIE_DOMAIN: z.string().optional(),

  DATABASE_URL: z.string().min(1),
  /** Connections per process (the API and an in-process worker each have a pool). */
  PG_POOL_MAX: z.coerce.number().int().min(1).max(100).default(10),
  /** Unset: in-process store (single instance only). */
  REDIS_URL: optionalUrl,
  /** Unset: in-process event bus (single instance only; requires RUN_WORKER_IN_API=true). */
  RABBITMQ_URL: optionalUrl,

  STORAGE_DRIVER: z.enum(['s3']).default('s3'),
  S3_ENDPOINT: z.string().optional(),
  S3_REGION: z.string().default('us-east-1'),
  S3_ACCESS_KEY_ID: z.string().optional(),
  S3_SECRET_ACCESS_KEY: z.string().optional(),
  S3_PUBLIC_BUCKET: z.string().default('pods-media-public'),
  S3_PRIVATE_BUCKET: z.string().default('pods-media-private'),
  S3_FORCE_PATH_STYLE: bool,
  MEDIA_CDN_URL: z.string().optional(),

  /** smtp (Mailpit locally) | ses / brevo (HTTPS APIs; for hosts that block SMTP) | log (write emails to the log). */
  MAIL_DRIVER: z.enum(['smtp', 'ses', 'brevo', 'log']).default('smtp'),
  SES_REGION: z.string().optional(),
  SES_ACCESS_KEY_ID: z.string().optional(),
  SES_SECRET_ACCESS_KEY: z.string().optional(),
  BREVO_API_KEY: z.string().optional(),
  MAIL_FROM: z.string().default('Pods <no-reply@pods.local>'),
  SMTP_URL: z.string().default('smtp://localhost:1025'),

  /** `log` writes pushes to the log (development); `expo` sends them through Expo. */
  PUSH_DRIVER: z.enum(['log', 'expo']).default('log'),
  EXPO_ACCESS_TOKEN: z.string().optional(),

  /**
   * Multiplies every rate limit. Raise it only on test stacks where one IP signs up many
   * accounts (the e2e suite). Must be 1 in production.
   */
  RATE_LIMIT_MULTIPLIER: z.coerce.number().int().min(1).max(1000).default(1),

  /** `fake` completes payments on a local test page; never allowed in production. `none` switches payments off. */
  PAYMENT_PROVIDER: z.enum(['fake', 'paystack', 'none']).default('fake'),
  PAYSTACK_SECRET_KEY: z.string().optional(),
  PAYSTACK_BASE_URL: z.string().default('https://api.paystack.co'),
  /** Platform share of each sale and tip, in basis points (2000 = 20%). */
  PLATFORM_FEE_BPS: z.coerce.number().int().min(0).max(10_000).default(2000),
  /** Creator earnings stay pending this long before they can be withdrawn. */
  EARNINGS_PENDING_DAYS: z.coerce.number().int().min(0).max(90).default(3),
});

export type Env = z.infer<typeof EnvSchema>;

const checks = (e: Env): string[] => [
  ...(e.NODE_ENV === 'production' && e.PAYMENT_PROVIDER === 'fake' ? ['PAYMENT_PROVIDER: the fake provider is for development only'] : []),
  ...(e.NODE_ENV === 'production' && e.RATE_LIMIT_MULTIPLIER !== 1 ? ['RATE_LIMIT_MULTIPLIER: must be 1 in production'] : []),
  ...(!e.RABBITMQ_URL && !e.RUN_WORKER_IN_API
    ? ['RABBITMQ_URL: required unless RUN_WORKER_IN_API=true (the in-process event bus only reaches a worker in the same process)']
    : []),
  ...(e.MAIL_DRIVER === 'ses' && !e.SES_REGION ? ['SES_REGION: required when MAIL_DRIVER=ses'] : []),
  ...(e.MAIL_DRIVER === 'brevo' && !e.BREVO_API_KEY ? ['BREVO_API_KEY: required when MAIL_DRIVER=brevo'] : []),
  ...(e.PAYMENT_PROVIDER === 'paystack' && !e.PAYSTACK_SECRET_KEY ? ['PAYSTACK_SECRET_KEY: required when PAYMENT_PROVIDER=paystack'] : []),
];

export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const parsed = EnvSchema.safeParse(source);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `  ${i.path.join('.')}: ${i.message}`).join('\n');
    throw new Error(`Invalid environment:\n${issues}`);
  }
  const problems = checks(parsed.data);
  if (problems.length) throw new Error(`Invalid environment:\n${problems.map((x) => `  ${x}`).join('\n')}`);
  return parsed.data;
}

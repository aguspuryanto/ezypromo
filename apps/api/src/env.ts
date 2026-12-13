import { z } from 'zod'

const schema = z.object({
  PORT: z.coerce.number().default(8787),
  WEB_ORIGIN: z.string().url().default('http://localhost:3000'),
  API_PUBLIC_URL: z.string().url().default('http://localhost:8787'),
  SUPABASE_URL: z.string().url(),
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(1),
  SUPABASE_DB_SCHEMA: z.string().default('ezypromo'),
  TOKEN_ENCRYPTION_KEY: z.string().regex(/^[0-9a-fA-F]{64}$/, 'harus 32 byte dalam format hex (64 karakter)'),
  CRON_SECRET: z.string().min(16),
  META_APP_ID: z.string().default(''),
  META_APP_SECRET: z.string().default(''),
  META_REDIRECT_URI: z.string().default(''),
  META_GRAPH_VERSION: z.string().default('v23.0'),
  /** Aktifkan permission Instagram (butuh use case Instagram di Meta App). */
  META_ENABLE_INSTAGRAM: z
    .enum(['true', 'false'])
    .default('true')
    .transform((v) => v === 'true'),
  /** Opsional: Configuration ID dari Facebook Login for Business (menggantikan daftar scope). */
  META_LOGIN_CONFIG_ID: z.string().default(''),
  MEDIA_BUCKET: z.string().default('campaign-media'),
  /** Opsional: basis URL halaman listing publik. Default: API_PUBLIC_URL tanpa akhiran /api. */
  LISTING_BASE_URL: z.string().url().or(z.literal('')).default(''),
})

const parsed = schema.safeParse(process.env)
if (!parsed.success) {
  console.error('Konfigurasi environment tidak valid:')
  for (const issue of parsed.error.issues) console.error(`  - ${issue.path.join('.')}: ${issue.message}`)
  process.exit(1)
}

export const env = parsed.data
export const metaConfigured = () => Boolean(env.META_APP_ID && env.META_APP_SECRET && env.META_REDIRECT_URI)

/** Zona waktu operasional (WIB). */
export const TZ = 'Asia/Jakarta'
export const TZ_OFFSET = '+07:00'

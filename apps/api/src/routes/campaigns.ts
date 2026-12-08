import {
  CAMPAIGN_STATUSES,
  CERTIFICATES,
  PLATFORMS,
  PROPERTY_TYPES,
  formatRupiah,
  type Campaign,
  type Platform,
} from '@ezypromo/shared'
import { zValidator } from '@hono/zod-validator'
import { Hono } from 'hono'
import { HTTPException } from 'hono/http-exception'
import { z } from 'zod'
import { env } from '../env'
import { buildSchedule } from '../lib/schedule'
import { check, checkMaybe, supabase } from '../lib/supabase'
import { requireAuth, type AppEnv } from '../middleware/auth'

const optionalText = z
  .string()
  .trim()
  .max(5000)
  .nullish()
  .transform((v) => (v ? v : null))

const optionalNumber = z.number().positive().max(1e15).nullish().transform((v) => v ?? null)

const campaignInput = z.object({
  name: z.string().trim().min(1).max(200),
  property_title: z.string().trim().min(1).max(300),
  property_type: z.enum(PROPERTY_TYPES).default('tanah'),
  location: optionalText,
  land_area_m2: optionalNumber,
  building_area_m2: optionalNumber,
  certificate: z.enum(CERTIFICATES).nullish().transform((v) => v ?? null),
  price_idr: z.number().int().positive().max(1e15).nullish().transform((v) => v ?? null),
  price_text: optionalText,
  description: optionalText,
  highlights: optionalText,
  potentials: optionalText,
  closing_text: optionalText,
  contact_name: optionalText,
  contact_phone: optionalText,
  contact_text: optionalText,
  listing_label: optionalText,
  listing_url: z
    .string()
    .trim()
    .url('URL listing tidak valid')
    .nullish()
    .or(z.literal(''))
    .transform((v) => (v ? v : null)),
  hashtags: optionalText,
  status: z.enum(CAMPAIGN_STATUSES).default('active'),
})

/** price_text selalu mengikuti price_idr bila diisi (dipakai di daftar kampanye). */
function withPriceText<T extends { price_idr?: number | null; price_text?: string | null }>(input: T): T {
  return input.price_idr ? { ...input, price_text: formatRupiah(input.price_idr) } : input
}

const scheduleInput = z.object({
  startDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  days: z.number().int().min(1).max(90).default(30),
  platforms: z.array(z.enum(PLATFORMS)).min(1).optional(),
})

/** Status jadwal yang boleh diganti saat jadwal dibuat ulang. */
const REPLACEABLE = ['draft', 'scheduled', 'manual_required', 'failed', 'cancelled']

export async function getOwnedCampaign(userId: string, id: string): Promise<Campaign> {
  const data = checkMaybe(
    await supabase.from('campaigns').select('*').eq('id', id).eq('owner_id', userId).maybeSingle(),
  )
  if (!data) throw new HTTPException(404, { message: 'Kampanye tidak ditemukan' })
  return data as Campaign
}

export const campaigns = new Hono<AppEnv>()
  .use('*', requireAuth)

  .get('/', async (c) => {
    const data = check(
      await supabase
        .from('campaigns')
        .select('*, media_assets(count), scheduled_posts(count)')
        .eq('owner_id', c.get('userId'))
        .order('created_at', { ascending: false }),
    )
    return c.json(data)
  })

  .post('/', zValidator('json', campaignInput), async (c) => {
    const data = check(
      await supabase
        .from('campaigns')
        .insert({ ...withPriceText(c.req.valid('json')), owner_id: c.get('userId') })
        .select()
        .single(),
    )
    return c.json(data, 201)
  })

  .get('/:id', async (c) => {
    const campaign = await getOwnedCampaign(c.get('userId'), c.req.param('id'))
    const media = check(
      await supabase.from('media_assets').select('*').eq('campaign_id', campaign.id).order('sort_order'),
    )
    return c.json({ ...campaign, media })
  })

  .patch('/:id', zValidator('json', campaignInput.partial()), async (c) => {
    const campaign = await getOwnedCampaign(c.get('userId'), c.req.param('id'))
    const data = check(
      await supabase.from('campaigns').update(withPriceText(c.req.valid('json'))).eq('id', campaign.id).select().single(),
    )
    return c.json(data)
  })

  .delete('/:id', async (c) => {
    const campaign = await getOwnedCampaign(c.get('userId'), c.req.param('id'))
    const media = check(await supabase.from('media_assets').select('storage_path').eq('campaign_id', campaign.id))
    if (media.length) {
      await supabase.storage.from(env.MEDIA_BUCKET).remove(media.map((m) => m.storage_path))
    }
    checkMaybe(await supabase.from('campaigns').delete().eq('id', campaign.id))
    return c.body(null, 204)
  })

  /** Buat ulang jadwal: ganti posting yang belum terbit, pertahankan yang sudah terbit/diproses. */
  .post('/:id/schedule', zValidator('json', scheduleInput), async (c) => {
    const userId = c.get('userId')
    const campaign = await getOwnedCampaign(userId, c.req.param('id'))
    const input = c.req.valid('json')

    const [images, accounts] = await Promise.all([
      supabase
        .from('media_assets')
        .select('id')
        .eq('campaign_id', campaign.id)
        .eq('media_type', 'image')
        .order('sort_order')
        .then(check),
      supabase
        .from('platform_accounts')
        .select('id, platform')
        .eq('owner_id', userId)
        .eq('status', 'connected')
        .order('created_at')
        .then(check),
    ])

    const accountMap: Partial<Record<Platform, string>> = {}
    for (const a of accounts) accountMap[a.platform as Platform] ??= a.id

    const rows = buildSchedule(campaign, {
      startDate: input.startDate,
      days: input.days,
      platforms: input.platforms,
      accounts: accountMap,
      imageIds: images.map((m) => m.id),
    })

    checkMaybe(
      await supabase.from('scheduled_posts').delete().eq('campaign_id', campaign.id).in('status', REPLACEABLE),
    )
    if (rows.length) checkMaybe(await supabase.from('scheduled_posts').insert(rows))
    if (campaign.status !== 'active') {
      checkMaybe(await supabase.from('campaigns').update({ status: 'active' }).eq('id', campaign.id))
    }

    return c.json({ created: rows.length })
  })

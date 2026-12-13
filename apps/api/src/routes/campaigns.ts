import {
  CAMPAIGN_STATUSES,
  CERTIFICATES,
  PLATFORMS,
  PROPERTY_TYPES,
  formatRupiah,
  normalizeTags,
  slugify,
  type Campaign,
} from '@ezypromo/shared'
import { zValidator } from '@hono/zod-validator'
import { Hono } from 'hono'
import { HTTPException } from 'hono/http-exception'
import { randomBytes } from 'node:crypto'
import { z } from 'zod'
import { env } from '../env'
import { planGroupTasks, postsWithGroupShares } from '../lib/groupSchedule'
import { listingPageUrl, withListingUrl } from '../lib/listing'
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
  group_tags: z.array(z.string().max(100)).max(20).transform((tags) => normalizeTags(tags)).optional(),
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
    return c.json(data.map(withListingUrl))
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
    return c.json({ ...withListingUrl(campaign), media })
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

  /** Aktifkan/nonaktifkan halaman listing publik /p/<slug>. Slug dibuat sekali dan dipakai ulang. */
  .post('/:id/public-page', zValidator('json', z.object({ enabled: z.boolean() })), async (c) => {
    const campaign = await getOwnedCampaign(c.get('userId'), c.req.param('id'))
    if (!c.req.valid('json').enabled) {
      checkMaybe(await supabase.from('campaigns').update({ public_slug: null }).eq('id', campaign.id))
      return c.json({ public_slug: null, listing_page_url: null })
    }
    if (campaign.public_slug) {
      return c.json({ public_slug: campaign.public_slug, listing_page_url: listingPageUrl(campaign.public_slug) })
    }

    const base = slugify(campaign.property_title) || 'listing'
    for (let i = 0; i < 5; i++) {
      // Akhiran acak: slug tidak bisa ditebak dari judul saja, dan bentrok antar-pengguna praktis mustahil.
      const slug = `${base}-${randomBytes(3).toString('hex')}`
      const { error } = await supabase.from('campaigns').update({ public_slug: slug }).eq('id', campaign.id)
      if (!error) return c.json({ public_slug: slug, listing_page_url: listingPageUrl(slug) })
      if (error.code !== '23505') throw new HTTPException(500, { message: error.message })
    }
    throw new HTTPException(500, { message: 'Gagal membuat alamat halaman listing, coba lagi.' })
  })

  /** Buat ulang jadwal: ganti posting yang belum terbit, pertahankan yang sudah terbit/diproses. */
  .post('/:id/schedule', zValidator('json', scheduleInput), async (c) => {
    const userId = c.get('userId')
    const campaign = await getOwnedCampaign(userId, c.req.param('id'))
    const input = c.req.valid('json')

    // Jadwal tidak diikat ke akun tertentu: saat terbit, publisher memposting ke semua akun
    // terhubung untuk platform tersebut (multi-Page), termasuk akun yang baru dihubungkan nanti.
    const images = check(
      await supabase
        .from('media_assets')
        .select('id')
        .eq('campaign_id', campaign.id)
        .eq('media_type', 'image')
        .order('sort_order'),
    )

    const built = buildSchedule(campaign, {
      startDate: input.startDate,
      days: input.days,
      platforms: input.platforms,
      imageIds: images.map((m) => m.id),
    })

    // Jadwal yang sudah terbit di sebagian akun atau sudah dibagikan ke sebagian grup dipertahankan
    // (dilanjutkan, bukan diulang), agar riwayatnya tidak hilang.
    const withShares = await postsWithGroupShares(campaign.id)
    let replace = supabase
      .from('scheduled_posts')
      .delete()
      .eq('campaign_id', campaign.id)
      .in('status', REPLACEABLE)
      .eq('published_targets', '{}')
    if (withShares.length) replace = replace.not('id', 'in', `(${withShares.join(',')})`)
    checkMaybe(await replace)

    const { rows, groupCount } = await planGroupTasks(userId, campaign, built)
    if (rows.length) checkMaybe(await supabase.from('scheduled_posts').insert(rows))
    if (campaign.status !== 'active') {
      checkMaybe(await supabase.from('campaigns').update({ status: 'active' }).eq('id', campaign.id))
    }

    const groupTasks = rows.filter((r) => r.platform === 'facebook_group').length
    const groupWarning =
      built.some((r) => r.platform === 'facebook_group') && !groupCount
        ? campaign.group_tags?.length
          ? `Tidak ada grup aktif dengan label ${campaign.group_tags.join(', ')}; tugas grup dilewati.`
          : 'Belum ada grup Facebook aktif; tugas grup dilewati. Tambahkan grup di Integrasi Platform.'
        : null
    return c.json({ created: rows.length, groupTasks, groupWarning })
  })

import { PLATFORM_LABEL, POST_STATUSES, POST_STATUS_LABEL, type Platform, type PostStatus } from '@ezypromo/shared'
import { zValidator } from '@hono/zod-validator'
import { Hono } from 'hono'
import { HTTPException } from 'hono/http-exception'
import { z } from 'zod'
import { TZ } from '../env'
import { check, checkMaybe, supabase } from '../lib/supabase'
import { requireAuth, type AppEnv } from '../middleware/auth'
import { logEvent, publishOne } from '../services/publisher'

const listQuery = z.object({
  campaign_id: z.string().uuid().optional(),
  status: z.enum(POST_STATUSES).optional(),
  from: z.string().datetime({ offset: true }).optional(),
  to: z.string().datetime({ offset: true }).optional(),
})

const patchInput = z
  .object({
    /** published = tandai selesai (manual), cancelled = batalkan, scheduled = jadwalkan ulang */
    status: z.enum(['published', 'cancelled', 'scheduled']).optional(),
    caption: z.string().trim().min(1).max(5000).optional(),
    scheduled_at: z.string().datetime({ offset: true }).optional(),
    external_post_id: z.string().trim().max(300).optional(),
  })
  .refine((v) => Object.keys(v).length > 0, 'Tidak ada perubahan')

const POST_SELECT =
  'id, campaign_id, platform, platform_account_id, media_asset_id, caption, scheduled_at, status, attempts, external_post_id, published_at, last_error, created_at, campaigns!inner(name, owner_id), media_assets(public_url)'

async function listPosts(userId: string, q: z.infer<typeof listQuery>) {
  let query = supabase
    .from('scheduled_posts')
    .select(POST_SELECT)
    .eq('campaigns.owner_id', userId)
    .order('scheduled_at')
    .limit(2000)
  if (q.campaign_id) query = query.eq('campaign_id', q.campaign_id)
  if (q.status) query = query.eq('status', q.status)
  if (q.from) query = query.gte('scheduled_at', q.from)
  if (q.to) query = query.lte('scheduled_at', q.to)
  return check(await query)
}

async function getOwnedPost(userId: string, id: string) {
  const post = checkMaybe(
    await supabase
      .from('scheduled_posts')
      .select('id, status, campaigns!inner(owner_id)')
      .eq('id', id)
      .eq('campaigns.owner_id', userId)
      .maybeSingle(),
  )
  if (!post) throw new HTTPException(404, { message: 'Jadwal tidak ditemukan' })
  return post as { id: string; status: PostStatus }
}

const csvCell = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`

export const posts = new Hono<AppEnv>()
  .use('*', requireAuth)

  .get('/', zValidator('query', listQuery), async (c) => {
    return c.json(await listPosts(c.get('userId'), c.req.valid('query')))
  })

  .get('/export.csv', zValidator('query', listQuery), async (c) => {
    const rows = await listPosts(c.get('userId'), c.req.valid('query'))
    const fmt = new Intl.DateTimeFormat('sv-SE', { timeZone: TZ, dateStyle: 'short', timeStyle: 'short' })
    const lines = [
      ['tanggal_wib', 'kampanye', 'platform', 'status', 'caption', 'external_post_id'].map(csvCell).join(','),
      ...rows.map((p: any) =>
        [
          fmt.format(new Date(p.scheduled_at)),
          p.campaigns?.name,
          PLATFORM_LABEL[p.platform as Platform],
          POST_STATUS_LABEL[p.status as PostStatus],
          p.caption,
          p.external_post_id,
        ]
          .map(csvCell)
          .join(','),
      ),
    ]
    return c.body('﻿' + lines.join('\r\n'), 200, {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': 'attachment; filename="ezypromo30-antrean.csv"',
    })
  })

  .get('/:id/logs', async (c) => {
    const post = await getOwnedPost(c.get('userId'), c.req.param('id'))
    const logs = check(
      await supabase
        .from('publication_logs')
        .select('id, event_type, message, created_at')
        .eq('scheduled_post_id', post.id)
        .order('created_at', { ascending: false }),
    )
    return c.json(logs)
  })

  .patch('/:id', zValidator('json', patchInput), async (c) => {
    const post = await getOwnedPost(c.get('userId'), c.req.param('id'))
    const input = c.req.valid('json')

    if (post.status === 'processing') {
      throw new HTTPException(409, { message: 'Posting sedang diproses, coba lagi sebentar.' })
    }
    if (post.status === 'published' && input.status !== undefined) {
      throw new HTTPException(409, { message: 'Posting sudah terbit.' })
    }

    const patch: Record<string, unknown> = { ...input }
    if (input.status === 'published') patch.published_at = new Date().toISOString()
    if (input.status === 'scheduled') {
      patch.attempts = 0
      patch.last_error = null
      patch.scheduled_at ??= new Date().toISOString()
    }

    const data = check(await supabase.from('scheduled_posts').update(patch).eq('id', post.id).select().single())
    if (input.status) {
      const event = { published: 'manual_done', cancelled: 'cancelled', scheduled: 'rescheduled' }[input.status]
      await logEvent(post.id, event, 'Diubah oleh pengguna')
    }
    return c.json(data)
  })

  .post('/:id/publish', async (c) => {
    const post = await getOwnedPost(c.get('userId'), c.req.param('id'))
    if (post.status === 'processing') {
      throw new HTTPException(409, { message: 'Posting sedang diproses, coba lagi sebentar.' })
    }
    if (post.status === 'published') {
      throw new HTTPException(409, { message: 'Posting sudah terbit.' })
    }

    const updated = check(
      await supabase
        .from('scheduled_posts')
        .update({ status: 'processing', attempts: post.attempts + 1 })
        .eq('id', post.id)
        .select()
        .single(),
    )
    const result = await publishOne(updated as any)
    return c.json({ result })
  })

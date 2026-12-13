import { PLATFORM_LABEL, POST_STATUSES, POST_STATUS_LABEL, type Platform, type PostStatus, type ScheduledPost } from '@ezypromo/shared'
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
  'id, campaign_id, platform, platform_account_id, media_asset_id, caption, scheduled_at, status, attempts, external_post_id, published_at, last_error, created_at, target_group_ids, campaigns!inner(name, owner_id), media_assets(public_url), group_post_shares(group_id, posted_at)'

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

type OwnedPost = { id: string; status: PostStatus; platform: Platform; target_group_ids: string[] | null }

async function getOwnedPost(userId: string, id: string) {
  const post = checkMaybe(
    await supabase
      .from('scheduled_posts')
      .select('id, status, platform, target_group_ids, campaigns!inner(owner_id)')
      .eq('id', id)
      .eq('campaigns.owner_id', userId)
      .maybeSingle(),
  )
  if (!post) throw new HTTPException(404, { message: 'Jadwal tidak ditemukan' })
  return post as OwnedPost
}

/** Pastikan posting Facebook ini bisa dibagikan ke grup milik pengguna; kembalikan nama grup. */
async function getOwnedGroupForPost(userId: string, postId: string, groupId: string) {
  const post = await getOwnedPost(userId, postId)
  if (post.platform !== 'facebook' && post.platform !== 'facebook_group') {
    throw new HTTPException(400, { message: 'Posting grup hanya untuk jadwal Grup Facebook / Facebook Page.' })
  }
  if (post.status === 'cancelled' || post.status === 'processing') {
    throw new HTTPException(409, { message: 'Jadwal ini tidak bisa dibagikan ke grup sekarang.' })
  }
  const group = checkMaybe(
    await supabase
      .from('facebook_groups')
      .select('id, name')
      .eq('id', groupId)
      .eq('owner_id', userId)
      .maybeSingle(),
  )
  if (!group) throw new HTTPException(404, { message: 'Grup tidak ditemukan' })
  return { post, group: group as { id: string; name: string } }
}

async function listShares(postId: string) {
  return check(
    await supabase
      .from('group_post_shares')
      .select('group_id, posted_at')
      .eq('scheduled_post_id', postId)
      .order('posted_at'),
  )
}

/**
 * Tugas Grup Facebook selesai bila semua grup sasarannya (yang masih aktif) sudah dibagikan.
 * Jadwal Facebook Page lama (sebelum ada kanal grup): selesai bila semua grup aktif sudah dibagikan dan
 * tidak ada Page terhubung; jika ada Page, publisher yang menerbitkan dan grup hanya dicatat.
 */
async function completeIfAllGroupsShared(userId: string, post: OwnedPost) {
  if (!['scheduled', 'manual_required', 'failed'].includes(post.status)) return post.status
  if (post.platform === 'facebook_group') return completeGroupTask(userId, post)

  const [activeGroups, shares, pages] = await Promise.all([
    supabase.from('facebook_groups').select('id').eq('owner_id', userId).eq('active', true),
    listShares(post.id),
    supabase
      .from('platform_accounts')
      .select('id', { count: 'exact', head: true })
      .eq('owner_id', userId)
      .eq('platform', 'facebook')
      .eq('status', 'connected')
      .not('external_account_id', 'is', null),
  ])
  const groupIds = (check(activeGroups) as { id: string }[]).map((g) => g.id)
  const shared = new Set((shares as { group_id: string }[]).map((s) => s.group_id))
  if (!groupIds.length || !groupIds.every((id) => shared.has(id)) || (pages.count ?? 0) > 0) return post.status

  check(
    await supabase
      .from('scheduled_posts')
      .update({ status: 'published', published_at: new Date().toISOString(), last_error: null })
      .eq('id', post.id)
      .select('id')
      .single(),
  )
  await logEvent(post.id, 'manual_done', `Sudah dibagikan ke semua ${groupIds.length} grup aktif`)
  return 'published' as const
}

async function completeGroupTask(userId: string, post: OwnedPost) {
  const [activeGroups, shares] = await Promise.all([
    supabase.from('facebook_groups').select('id').eq('owner_id', userId).eq('active', true).then(check),
    listShares(post.id),
  ])
  const active = new Set((activeGroups as { id: string }[]).map((g) => g.id))
  const targets = (post.target_group_ids ?? [...active]).filter((id) => active.has(id))
  const shared = new Set((shares as { group_id: string }[]).map((s) => s.group_id))
  if (!targets.length || !targets.every((id) => shared.has(id))) return post.status

  check(
    await supabase
      .from('scheduled_posts')
      .update({ status: 'published', published_at: new Date().toISOString(), last_error: null })
      .eq('id', post.id)
      .select('id')
      .single(),
  )
  await logEvent(post.id, 'manual_done', `Sudah dibagikan ke semua ${targets.length} grup sasaran`)
  return 'published' as const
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

  /** Tandai posting ini sudah dibagikan (manual) ke satu grup Facebook. */
  .put('/:id/groups/:groupId', async (c) => {
    const userId = c.get('userId')
    const { post, group } = await getOwnedGroupForPost(userId, c.req.param('id'), c.req.param('groupId'))
    checkMaybe(
      await supabase
        .from('group_post_shares')
        .upsert({ scheduled_post_id: post.id, group_id: group.id }, { onConflict: 'scheduled_post_id,group_id', ignoreDuplicates: true }),
    )
    await logEvent(post.id, 'group_shared', `Dibagikan ke grup "${group.name}"`)
    const status = await completeIfAllGroupsShared(userId, post)
    return c.json({ shares: await listShares(post.id), status })
  })

  /** Batalkan tanda "sudah dibagikan" untuk satu grup. */
  .delete('/:id/groups/:groupId', async (c) => {
    const { post, group } = await getOwnedGroupForPost(c.get('userId'), c.req.param('id'), c.req.param('groupId'))
    checkMaybe(
      await supabase.from('group_post_shares').delete().eq('scheduled_post_id', post.id).eq('group_id', group.id),
    )
    await logEvent(post.id, 'group_unshared', `Tanda grup "${group.name}" dibatalkan`)
    return c.json({ shares: await listShares(post.id), status: post.status })
  })

  .post('/:id/publish', async (c) => {
    const post = await getOwnedPost(c.get('userId'), c.req.param('id'))
    if (post.status === 'processing') {
      throw new HTTPException(409, { message: 'Posting sedang diproses, coba lagi sebentar.' })
    }
    if (post.status === 'published') {
      throw new HTTPException(409, { message: 'Posting sudah terbit.' })
    }

    // Publikasi manual = percobaan baru: attempts mulai dari 1 sehingga, bila gagal, publisher
    // menjadwalkan retry dengan jeda normal (10, lalu 20 menit) seperti jadwal dari cron.
    // processing_started_at diisi agar posting yang macet (mis. fungsi timeout) diklaim ulang oleh cron.
    // Filter status membuat klaim ini atomik: klik ganda atau cron yang berjalan bersamaan tidak memposting dua kali.
    const updated = checkMaybe(
      await supabase
        .from('scheduled_posts')
        .update({ status: 'processing', attempts: 1, processing_started_at: new Date().toISOString() })
        .eq('id', post.id)
        .not('status', 'in', '(processing,published)')
        .select()
        .maybeSingle(),
    )
    if (!updated) throw new HTTPException(409, { message: 'Posting sedang diproses atau sudah terbit.' })
    const result = await publishOne(updated as ScheduledPost)
    return c.json({ result })
  })

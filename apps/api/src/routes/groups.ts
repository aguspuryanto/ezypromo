import { GROUP_BULK_IMPORT_MAX, defaultFacebookGroupName, normalizeFacebookGroupUrl, normalizeTags } from '@ezypromo/shared'
import { zValidator } from '@hono/zod-validator'
import { Hono } from 'hono'
import { HTTPException } from 'hono/http-exception'
import { z } from 'zod'
import { getGroupSettings } from '../lib/groupSchedule'
import { check, supabase } from '../lib/supabase'
import { requireAuth, type AppEnv } from '../middleware/auth'

/**
 * Daftar grup Facebook untuk posting berbantuan.
 * Tidak ada login/otomasi ke Facebook: aplikasi hanya menyimpan URL grup, pengguna yang memposting.
 */

const groupUrl = z
  .string()
  .trim()
  .max(500)
  .transform((v, ctx) => {
    const url = normalizeFacebookGroupUrl(v)
    if (!url) {
      ctx.addIssue({ code: 'custom', message: 'URL grup harus seperti https://www.facebook.com/groups/namagrup' })
      return z.NEVER
    }
    return url
  })

const tagsInput = z
  .array(z.string().max(100))
  .max(20)
  .transform((tags) => normalizeTags(tags))

const createInput = z.object({
  name: z.string().trim().min(1, 'Nama grup wajib diisi').max(200),
  url: groupUrl,
  tags: tagsInput.default([]),
})

const bulkInput = z.object({
  urls: z
    .array(z.string().max(500))
    .min(1, 'Tempel minimal satu URL grup')
    .max(GROUP_BULK_IMPORT_MAX, `Maksimal ${GROUP_BULK_IMPORT_MAX} URL per impor`),
  /** Label yang diberikan ke semua grup hasil impor ini. */
  tags: tagsInput.default([]),
})

const settingsInput = z.object({
  group_daily_limit: z.number().int().min(1).max(50),
  group_repeat_days: z.number().int().min(1).max(30),
})

const patchInput = z
  .object({
    name: z.string().trim().min(1).max(200).optional(),
    url: groupUrl.optional(),
    active: z.boolean().optional(),
    tags: tagsInput.optional(),
  })
  .refine((v) => Object.keys(v).length > 0, 'Tidak ada perubahan')

const GROUP_SELECT = 'id, name, url, active, tags, created_at'

function duplicateGuard(error: { code?: string; message: string } | null) {
  if (error?.code === '23505') throw new HTTPException(409, { message: 'Grup dengan URL ini sudah ada.' })
  if (error) throw new HTTPException(500, { message: error.message })
}

export const groups = new Hono<AppEnv>()
  .use('*', requireAuth)

  .get('/', async (c) => {
    const data = check(
      await supabase
        .from('facebook_groups')
        .select(GROUP_SELECT)
        .eq('owner_id', c.get('userId'))
        .order('created_at'),
    )
    return c.json(data)
  })

  /** Pengaturan rotasi grup (batas per hari, jeda per grup per kampanye). */
  .get('/settings', async (c) => c.json(await getGroupSettings(c.get('userId'))))

  .put('/settings', zValidator('json', settingsInput), async (c) => {
    const data = check(
      await supabase
        .from('user_settings')
        .upsert({ owner_id: c.get('userId'), ...c.req.valid('json') })
        .select('group_daily_limit, group_repeat_days')
        .single(),
    )
    return c.json(data)
  })

  .post('/', zValidator('json', createInput), async (c) => {
    const { data, error } = await supabase
      .from('facebook_groups')
      .insert({ ...c.req.valid('json'), owner_id: c.get('userId') })
      .select(GROUP_SELECT)
      .single()
    duplicateGuard(error)
    return c.json(data, 201)
  })

  /**
   * Impor banyak URL sekaligus. URL tidak valid dilewati, duplikat (di input maupun yang sudah tersimpan)
   * diabaikan, nama diisi otomatis dari URL dan bisa diganti kemudian.
   */
  .post('/bulk', zValidator('json', bulkInput), async (c) => {
    const userId = c.get('userId')
    const { tags } = c.req.valid('json')
    const invalid: string[] = []
    const unique = new Set<string>()
    for (const raw of c.req.valid('json').urls) {
      if (!raw.trim()) continue
      const url = normalizeFacebookGroupUrl(raw)
      if (url) unique.add(url)
      else invalid.push(raw.trim())
    }

    let added = 0
    if (unique.size) {
      const inserted = check(
        await supabase
          .from('facebook_groups')
          .upsert(
            [...unique].map((url) => ({ owner_id: userId, url, name: defaultFacebookGroupName(url), tags })),
            { onConflict: 'owner_id,url', ignoreDuplicates: true },
          )
          .select('id'),
      )
      added = inserted.length
    }
    return c.json({ added, skipped: unique.size - added, invalid })
  })

  .patch('/:id', zValidator('json', patchInput), async (c) => {
    const { data, error } = await supabase
      .from('facebook_groups')
      .update(c.req.valid('json'))
      .eq('id', c.req.param('id'))
      .eq('owner_id', c.get('userId'))
      .select(GROUP_SELECT)
      .maybeSingle()
    duplicateGuard(error)
    if (!data) throw new HTTPException(404, { message: 'Grup tidak ditemukan' })
    return c.json(data)
  })

  .delete('/:id', async (c) => {
    const data = check(
      await supabase
        .from('facebook_groups')
        .delete()
        .eq('id', c.req.param('id'))
        .eq('owner_id', c.get('userId'))
        .select('id'),
    )
    if (!data.length) throw new HTTPException(404, { message: 'Grup tidak ditemukan' })
    return c.body(null, 204)
  })

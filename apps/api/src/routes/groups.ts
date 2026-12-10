import { normalizeFacebookGroupUrl } from '@ezypromo/shared'
import { zValidator } from '@hono/zod-validator'
import { Hono } from 'hono'
import { HTTPException } from 'hono/http-exception'
import { z } from 'zod'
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

const createInput = z.object({
  name: z.string().trim().min(1, 'Nama grup wajib diisi').max(200),
  url: groupUrl,
})

const patchInput = z
  .object({
    name: z.string().trim().min(1).max(200).optional(),
    url: groupUrl.optional(),
    active: z.boolean().optional(),
  })
  .refine((v) => Object.keys(v).length > 0, 'Tidak ada perubahan')

const GROUP_SELECT = 'id, name, url, active, created_at'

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

  .post('/', zValidator('json', createInput), async (c) => {
    const { data, error } = await supabase
      .from('facebook_groups')
      .insert({ ...c.req.valid('json'), owner_id: c.get('userId') })
      .select(GROUP_SELECT)
      .single()
    duplicateGuard(error)
    return c.json(data, 201)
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

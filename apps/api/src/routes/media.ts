import { zValidator } from '@hono/zod-validator'
import { Hono } from 'hono'
import { HTTPException } from 'hono/http-exception'
import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import { env } from '../env'
import { check, checkMaybe, supabase } from '../lib/supabase'
import { requireAuth, type AppEnv } from '../middleware/auth'
import { getOwnedCampaign } from './campaigns'

const ALLOWED_TYPES: Record<string, { ext: string; kind: 'image' | 'video' }> = {
  'image/jpeg': { ext: 'jpg', kind: 'image' },
  'image/png': { ext: 'png', kind: 'image' },
  'image/webp': { ext: 'webp', kind: 'image' },
  'video/mp4': { ext: 'mp4', kind: 'video' },
}

const uploadInput = z.object({
  contentType: z.string().refine((t) => t in ALLOWED_TYPES, 'Tipe file tidak didukung (JPG, PNG, WEBP, MP4)'),
})

const registerInput = z.object({
  storage_path: z.string().min(1),
  alt_text: z.string().trim().max(500).nullish(),
})

/**
 * Alur upload:
 * 1. POST /campaigns/:id/media/upload-url  -> signed upload URL (berlaku singkat)
 * 2. Frontend upload file langsung ke Supabase Storage dengan token tsb
 * 3. POST /campaigns/:id/media              -> daftarkan materi ke database
 */
// Router ini di-mount di '/', jadi auth dibatasi ke path-nya sendiri
// (jangan '*', karena akan ikut memblokir /internal dan callback OAuth).
export const media = new Hono<AppEnv>()
  .use('/campaigns/:id/media/*', requireAuth)
  .use('/campaigns/:id/media', requireAuth)
  .use('/media/*', requireAuth)

  .post('/campaigns/:id/media/upload-url', zValidator('json', uploadInput), async (c) => {
    const userId = c.get('userId')
    const campaign = await getOwnedCampaign(userId, c.req.param('id'))
    const { ext } = ALLOWED_TYPES[c.req.valid('json').contentType]!
    const path = `${userId}/${campaign.id}/${randomUUID()}.${ext}`

    const { data, error } = await supabase.storage.from(env.MEDIA_BUCKET).createSignedUploadUrl(path)
    if (error) throw new HTTPException(500, { message: error.message })
    return c.json({ bucket: env.MEDIA_BUCKET, path: data.path, token: data.token })
  })

  .post('/campaigns/:id/media', zValidator('json', registerInput), async (c) => {
    const userId = c.get('userId')
    const campaign = await getOwnedCampaign(userId, c.req.param('id'))
    const { storage_path, alt_text } = c.req.valid('json')

    if (!storage_path.startsWith(`${userId}/${campaign.id}/`)) {
      throw new HTTPException(400, { message: 'Path materi tidak valid' })
    }
    const ext = storage_path.split('.').pop() ?? ''
    const kind = Object.values(ALLOWED_TYPES).find((t) => t.ext === ext)?.kind
    if (!kind) throw new HTTPException(400, { message: 'Ekstensi materi tidak valid' })

    const { data: pub } = supabase.storage.from(env.MEDIA_BUCKET).getPublicUrl(storage_path)
    const { count } = await supabase
      .from('media_assets')
      .select('id', { count: 'exact', head: true })
      .eq('campaign_id', campaign.id)

    const data = check(
      await supabase
        .from('media_assets')
        .insert({
          campaign_id: campaign.id,
          storage_path,
          public_url: pub.publicUrl,
          media_type: kind,
          alt_text: alt_text ?? null,
          sort_order: count ?? 0,
        })
        .select()
        .single(),
    )
    return c.json(data, 201)
  })

  .delete('/media/:id', async (c) => {
    const userId = c.get('userId')
    const asset = checkMaybe(
      await supabase
        .from('media_assets')
        .select('id, storage_path, campaigns!inner(owner_id)')
        .eq('id', c.req.param('id'))
        .eq('campaigns.owner_id', userId)
        .maybeSingle(),
    ) as { id: string; storage_path: string } | null
    if (!asset) throw new HTTPException(404, { message: 'Materi tidak ditemukan' })

    await supabase.storage.from(env.MEDIA_BUCKET).remove([asset.storage_path])
    checkMaybe(await supabase.from('media_assets').delete().eq('id', asset.id))
    return c.body(null, 204)
  })

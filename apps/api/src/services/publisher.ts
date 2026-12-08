import { isApiPlatform, type ScheduledPost } from '@ezypromo/shared'
import { decrypt } from '../lib/crypto'
import { MetaError, publishFacebook, publishInstagram } from '../lib/meta'
import { supabase } from '../lib/supabase'

const MAX_ATTEMPTS = 3
const RETRY_DELAY_MIN = 10

export async function logEvent(postId: string, eventType: string, message?: string, response?: unknown) {
  await supabase.from('publication_logs').insert({
    scheduled_post_id: postId,
    event_type: eventType,
    message: message ?? null,
    response_json: response ?? null,
  })
}

async function updatePost(id: string, patch: Partial<ScheduledPost>) {
  const { error } = await supabase.from('scheduled_posts').update(patch).eq('id', id)
  if (error) throw new Error(`Gagal memperbarui posting ${id}: ${error.message}`)
}

/** Cari akun API terhubung untuk posting ini (akun di jadwal, atau akun default pemilik kampanye). */
async function resolveAccount(post: ScheduledPost) {
  if (post.platform_account_id) {
    const { data } = await supabase
      .from('platform_accounts')
      .select('id, external_account_id, status')
      .eq('id', post.platform_account_id)
      .maybeSingle()
    if (data?.status === 'connected') return data
  }

  const { data: campaign } = await supabase.from('campaigns').select('owner_id').eq('id', post.campaign_id).single()
  if (!campaign) return null
  const { data } = await supabase
    .from('platform_accounts')
    .select('id, external_account_id, status')
    .eq('owner_id', campaign.owner_id)
    .eq('platform', post.platform)
    .eq('status', 'connected')
    .order('created_at')
    .limit(1)
    .maybeSingle()
  return data
}

async function toManual(post: ScheduledPost, reason: string) {
  await updatePost(post.id, { status: 'manual_required', last_error: reason })
  await logEvent(post.id, 'manual_required', reason)
}

export async function publishOne(post: ScheduledPost): Promise<'published' | 'manual' | 'retry' | 'failed'> {
  // OLX & Rumah123: tidak ada API resmi -> jadikan tugas manual (pengingat).
  if (!isApiPlatform(post.platform)) {
    await toManual(post, 'Saatnya posting manual di platform ini.')
    return 'manual'
  }

  const account = await resolveAccount(post)
  if (!account?.external_account_id) {
    await toManual(post, 'Akun belum terhubung lewat API; silakan posting manual.')
    return 'manual'
  }

  const { data: cred } = await supabase
    .from('platform_credentials')
    .select('access_token_encrypted')
    .eq('platform_account_id', account.id)
    .maybeSingle()
  if (!cred) {
    await toManual(post, 'Token akun tidak ditemukan; hubungkan ulang akun Meta.')
    return 'manual'
  }

  let imageUrl: string | null = null
  if (post.media_asset_id) {
    const { data: media } = await supabase
      .from('media_assets')
      .select('public_url, media_type')
      .eq('id', post.media_asset_id)
      .maybeSingle()
    if (media?.media_type === 'image') imageUrl = media.public_url
  }

  if (post.platform === 'instagram' && !imageUrl) {
    await toManual(post, 'Instagram memerlukan gambar. Tambahkan materi gambar ke kampanye.')
    return 'manual'
  }

  try {
    const token = decrypt(cred.access_token_encrypted)
    const result =
      post.platform === 'facebook'
        ? await publishFacebook(account.external_account_id, token, post.caption, imageUrl)
        : await publishInstagram(account.external_account_id, token, post.caption, imageUrl!)

    await updatePost(post.id, {
      status: 'published',
      external_post_id: result.id,
      published_at: new Date().toISOString(),
      last_error: null,
      platform_account_id: account.id,
    })
    await logEvent(post.id, 'published', `Terbit di ${post.platform}`, result.raw)
    return 'published'
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    const response = err instanceof MetaError ? err.response : undefined

    if (post.attempts < MAX_ATTEMPTS) {
      const retryAt = new Date(Date.now() + RETRY_DELAY_MIN * post.attempts * 60_000)
      await updatePost(post.id, { status: 'scheduled', scheduled_at: retryAt.toISOString(), last_error: message })
      await logEvent(post.id, 'retry_scheduled', `Percobaan ${post.attempts} gagal: ${message}`, response)
      return 'retry'
    }
    await updatePost(post.id, { status: 'failed', last_error: message })
    await logEvent(post.id, 'failed', message, response)
    return 'failed'
  }
}

/** Ambil jadwal yang jatuh tempo lalu publikasikan. Dipanggil oleh Supabase Cron / worker. */
export async function runDuePosts(limit = 20) {
  const { data, error } = await supabase.rpc('claim_due_posts', { p_limit: limit })
  if (error) throw new Error(`claim_due_posts gagal: ${error.message}`)

  const summary = { claimed: 0, published: 0, manual: 0, retry: 0, failed: 0 }
  for (const post of (data ?? []) as ScheduledPost[]) {
    summary.claimed++
    try {
      summary[await publishOne(post)]++
    } catch (err) {
      summary.failed++
      console.error(`[publisher] posting ${post.id} error`, err)
    }
  }
  return summary
}

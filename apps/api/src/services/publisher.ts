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

/** Cari semua akun API terhubung untuk posting ini (akun spesifik di jadwal, atau semua akun terhubung pemilik kampanye). */
async function resolveAccounts(post: ScheduledPost) {
  if (post.platform_account_id) {
    const { data } = await supabase
      .from('platform_accounts')
      .select('id, external_account_id, status')
      .eq('id', post.platform_account_id)
      .maybeSingle()
    return data?.status === 'connected' && data.external_account_id ? [data] : []
  }

  const { data: campaign } = await supabase.from('campaigns').select('owner_id').eq('id', post.campaign_id).single()
  if (!campaign) return []
  const { data } = await supabase
    .from('platform_accounts')
    .select('id, external_account_id, status')
    .eq('owner_id', campaign.owner_id)
    .eq('platform', post.platform)
    .eq('status', 'connected')
    .not('external_account_id', 'is', null)
    .order('created_at')
  return (data ?? []).filter((a) => Boolean(a.external_account_id))
}

async function toManual(post: ScheduledPost, reason: string) {
  await updatePost(post.id, { status: 'manual_required', last_error: reason })
  await logEvent(post.id, 'manual_required', reason)
}

export async function publishOne(post: ScheduledPost): Promise<'published' | 'manual' | 'retry' | 'failed'> {
  // Tanpa API resmi (grup FB, akun pribadi, OLX, Rumah123) -> jadikan tugas manual (pengingat).
  if (!isApiPlatform(post.platform)) {
    const groups = post.target_group_ids?.length
    const reason =
      post.platform === 'facebook_group'
        ? `Saatnya posting ke ${groups ? `${groups} ` : ''}grup Facebook.`
        : 'Saatnya posting manual di platform ini.'
    await toManual(post, reason)
    return 'manual'
  }

  // Akun yang sudah berhasil di percobaan sebelumnya tidak diposting ulang (cegah posting ganda).
  const done: Record<string, string> = { ...(post.published_targets ?? {}) }

  const accounts = await resolveAccounts(post)
  if (!accounts.length && !Object.keys(done).length) {
    await toManual(post, 'Akun belum terhubung lewat API; silakan posting manual.')
    return 'manual'
  }

  const pending = accounts.filter((a) => !(a.id in done))
  const { data: creds } = pending.length
    ? await supabase
        .from('platform_credentials')
        .select('platform_account_id, access_token_encrypted')
        .in(
          'platform_account_id',
          pending.map((a) => a.id),
        )
    : { data: [] as { platform_account_id: string; access_token_encrypted: string }[] }
  const credMap = new Map((creds ?? []).map((c) => [c.platform_account_id, c.access_token_encrypted]))
  const targets = pending.filter((a) => credMap.has(a.id))
  if (!targets.length && !Object.keys(done).length) {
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

  if (targets.length && post.platform === 'instagram' && !imageUrl) {
    await toManual(post, 'Instagram memerlukan gambar. Tambahkan materi gambar ke kampanye.')
    return 'manual'
  }

  let currentAccount: (typeof targets)[number] | undefined
  const raws: unknown[] = []
  try {
    for (const account of targets) {
      currentAccount = account
      const token = decrypt(credMap.get(account.id)!)
      const result =
        post.platform === 'facebook'
          ? await publishFacebook(account.external_account_id!, token, post.caption, imageUrl)
          : await publishInstagram(account.external_account_id!, token, post.caption, imageUrl!)
      done[account.id] = result.id
      raws.push(result.raw)
      // Simpan segera: bila akun berikutnya gagal atau proses mati, akun ini tidak diposting ulang.
      await updatePost(post.id, { published_targets: done, external_post_id: Object.values(done).join(',') })
    }
    currentAccount = undefined

    const accountIds = Object.keys(done)
    await updatePost(post.id, {
      status: 'published',
      published_targets: done,
      external_post_id: Object.values(done).join(','),
      published_at: new Date().toISOString(),
      last_error: null,
      platform_account_id: accountIds.length === 1 ? accountIds[0]! : null,
    })
    await logEvent(post.id, 'published', `Terbit di ${post.platform} (${accountIds.length} akun)`, raws)
    return 'published'
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    const response = err instanceof MetaError ? err.response : undefined
    const doneCount = Object.keys(done).length
    const partial = doneCount ? ` Sudah terbit di ${doneCount} akun; akun tersebut tidak akan diposting ulang.` : ''

    // Token dicabut/kedaluwarsa: tandai akun 'expired' dan jangan retry; user harus menghubungkan ulang Meta.
    if (err instanceof MetaError && err.isTokenInvalid) {
      if (currentAccount) {
        await supabase.from('platform_accounts').update({ status: 'expired' }).eq('id', currentAccount.id)
      }
      const reason = `Token Meta tidak valid lagi (${message}). Buka Pengaturan lalu klik "Hubungkan ulang Meta".${partial}`
      await updatePost(post.id, { status: 'manual_required', last_error: reason })
      await logEvent(post.id, 'token_invalid', reason, response)
      return 'manual'
    }

    if (post.attempts < MAX_ATTEMPTS) {
      const retryAt = new Date(Date.now() + RETRY_DELAY_MIN * post.attempts * 60_000)
      await updatePost(post.id, { status: 'scheduled', scheduled_at: retryAt.toISOString(), last_error: message + partial })
      await logEvent(post.id, 'retry_scheduled', `Percobaan ${post.attempts} gagal: ${message}${partial}`, response)
      return 'retry'
    }
    await updatePost(post.id, { status: 'failed', last_error: message + partial })
    await logEvent(post.id, 'failed', message + partial, response)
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

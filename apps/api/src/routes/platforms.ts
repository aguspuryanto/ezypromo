import { Hono } from 'hono'
import { HTTPException } from 'hono/http-exception'
import { env, metaConfigured } from '../env'
import { encrypt, signState, verifyState } from '../lib/crypto'
import { buildAuthUrl, exchangeCodeForLongLivedToken, listPages } from '../lib/meta'
import { check, checkMaybe, supabase } from '../lib/supabase'
import { requireAuth, type AppEnv } from '../middleware/auth'

async function upsertAccount(row: {
  owner_id: string
  platform: 'facebook' | 'instagram'
  external_account_id: string
  account_label: string
  token: string
}) {
  const account = check(
    await supabase
      .from('platform_accounts')
      .upsert(
        {
          owner_id: row.owner_id,
          platform: row.platform,
          external_account_id: row.external_account_id,
          account_label: row.account_label,
          connection_mode: 'api',
          status: 'connected',
        },
        { onConflict: 'owner_id,platform,external_account_id' },
      )
      .select('id')
      .single(),
  )
  checkMaybe(
    await supabase.from('platform_credentials').upsert({
      platform_account_id: account.id,
      access_token_encrypted: encrypt(row.token),
      expires_at: null,
    }),
  )
}

const settingsUrl = (params: Record<string, string>) => {
  const url = new URL('/settings', env.WEB_ORIGIN)
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v)
  return url.toString()
}

export const platforms = new Hono<AppEnv>()
  .get('/', requireAuth, async (c) => {
    const accounts = check(
      await supabase
        .from('platform_accounts')
        .select('id, platform, account_label, external_account_id, connection_mode, status, created_at')
        .eq('owner_id', c.get('userId'))
        .order('created_at'),
    )
    return c.json({ metaConfigured: metaConfigured(), accounts })
  })

  /** Mulai OAuth Meta. Frontend memanggil ini lalu redirect ke `url`. */
  .get('/meta/connect', requireAuth, (c) => {
    if (!metaConfigured()) throw new HTTPException(400, { message: 'Meta App belum dikonfigurasi di server.' })
    const state = signState({ uid: c.get('userId') })
    return c.json({ url: buildAuthUrl(state) })
  })

  /** Callback OAuth Meta (dipanggil browser, tanpa header Authorization). */
  .get('/meta/callback', async (c) => {
    const { code, state, error, error_reason, error_description } = c.req.query()
    if (error || error_description) {
      return c.redirect(settingsUrl({ meta: 'error', message: error_description || error_reason || error || 'Ditolak oleh Meta' }))
    }
    if (!state) return c.redirect(settingsUrl({ meta: 'error', message: 'Meta tidak mengembalikan state OAuth.' }))

    const verified = verifyState<{ uid: string }>(state)
    if (!verified.ok || !verified.data.uid) {
      const reason = verified.ok ? 'format' : verified.reason
      console.warn(`[meta callback] state ditolak: ${reason}`)
      const message = {
        expired: 'Sesi menghubungkan Meta kedaluwarsa (lebih dari 10 menit). Klik "Hubungkan akun Meta" lagi.',
        signature:
          'State OAuth dibuat oleh server lain. Pastikan META_REDIRECT_URI mengarah ke server yang sama dengan tempat Anda membuka aplikasi, dan TOKEN_ENCRYPTION_KEY di semua server sama.',
        format: 'State OAuth tidak valid. Klik "Hubungkan akun Meta" lagi.',
      }[reason]
      return c.redirect(settingsUrl({ meta: 'error', message }))
    }
    if (!code) return c.redirect(settingsUrl({ meta: 'error', message: 'Meta tidak mengirim kode otorisasi.' }))
    const parsed = verified.data

    try {
      const userToken = await exchangeCodeForLongLivedToken(code)
      const pages = await listPages(userToken)
      if (!pages.length) {
        return c.redirect(settingsUrl({ meta: 'error', message: 'Tidak ada Facebook Page yang diizinkan.' }))
      }

      let igCount = 0
      for (const page of pages) {
        await upsertAccount({
          owner_id: parsed.uid,
          platform: 'facebook',
          external_account_id: page.id,
          account_label: page.name,
          token: page.access_token,
        })
        const ig = page.instagram_business_account
        if (ig) {
          igCount++
          await upsertAccount({
            owner_id: parsed.uid,
            platform: 'instagram',
            external_account_id: ig.id,
            account_label: ig.username ? `@${ig.username}` : `${page.name} (Instagram)`,
            token: page.access_token,
          })
        }
      }
      return c.redirect(settingsUrl({ meta: 'connected', pages: String(pages.length), ig: String(igCount) }))
    } catch (err) {
      console.error('[meta callback]', err)
      const message = err instanceof Error ? err.message : 'Gagal menghubungkan Meta'
      return c.redirect(settingsUrl({ meta: 'error', message }))
    }
  })

  .delete('/:id', requireAuth, async (c) => {
    const data = check(
      await supabase
        .from('platform_accounts')
        .delete()
        .eq('id', c.req.param('id'))
        .eq('owner_id', c.get('userId'))
        .select('id'),
    )
    if (!data.length) throw new HTTPException(404, { message: 'Akun tidak ditemukan' })
    return c.body(null, 204)
  })

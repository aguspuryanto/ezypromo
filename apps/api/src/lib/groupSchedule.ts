import { DEFAULT_GROUP_SETTINGS, groupMatchesTags, type Campaign, type GroupSettings } from '@ezypromo/shared'
import { assignGroupTargets, type GroupTaskRow } from './groupRotation'
import { todayLocal } from './schedule'
import { check, checkMaybe, supabase } from './supabase'

export async function getGroupSettings(userId: string): Promise<GroupSettings> {
  const row = checkMaybe(
    await supabase
      .from('user_settings')
      .select('group_daily_limit, group_repeat_days')
      .eq('owner_id', userId)
      .maybeSingle(),
  )
  return { ...DEFAULT_GROUP_SETTINGS, ...(row ?? {}) }
}

/** Id jadwal kampanye ini yang sudah punya catatan posting grup (jangan dihapus saat jadwal dibuat ulang). */
export async function postsWithGroupShares(campaignId: string): Promise<string[]> {
  const rows = check(
    await supabase
      .from('group_post_shares')
      .select('scheduled_post_id, scheduled_posts!inner(campaign_id)')
      .eq('scheduled_posts.campaign_id', campaignId),
  ) as { scheduled_post_id: string }[]
  return [...new Set(rows.map((r) => r.scheduled_post_id))]
}

/**
 * Isi target_group_ids untuk baris 'facebook_group' yang baru dibuat. Dipanggil SETELAH jadwal lama yang
 * bisa diganti dihapus, sehingga tugas grup yang tersisa (kampanye ini maupun lainnya) ikut dihitung.
 * Mengembalikan baris yang siap disimpan (tugas grup tanpa grup dibuang) dan jumlah grup sasaran.
 */
export async function planGroupTasks<T extends GroupTaskRow>(userId: string, campaign: Campaign, rows: T[]) {
  if (!rows.some((r) => r.platform === 'facebook_group')) return { rows, groupCount: 0 }

  const today = todayLocal()
  const [groups, settings, existing, shares] = await Promise.all([
    supabase
      .from('facebook_groups')
      .select('id, tags')
      .eq('owner_id', userId)
      .eq('active', true)
      .order('created_at')
      .then(check),
    getGroupSettings(userId),
    // Tugas grup yang sudah ada mulai hari ini, dari semua kampanye pengguna.
    supabase
      .from('scheduled_posts')
      .select('campaign_id, scheduled_at, target_group_ids, campaigns!inner(owner_id)')
      .eq('campaigns.owner_id', userId)
      .eq('platform', 'facebook_group')
      .neq('status', 'cancelled')
      .gte('scheduled_at', `${today}T00:00:00+07:00`)
      .then(check),
    // Kapan terakhir tiap grup menerima kampanye ini.
    supabase
      .from('group_post_shares')
      .select('group_id, posted_at, scheduled_posts!inner(campaign_id)')
      .eq('scheduled_posts.campaign_id', campaign.id)
      .then(check),
  ])

  const groupIds = (groups as { id: string; tags: string[] }[])
    .filter((g) => groupMatchesTags(g.tags ?? [], campaign.group_tags))
    .map((g) => g.id)

  const usedPerDay = new Map<string, number>()
  const lastAssigned = new Map<string, string>()
  const remember = (id: string, at: string) => {
    const prev = lastAssigned.get(id)
    if (!prev || Date.parse(prev) < Date.parse(at)) lastAssigned.set(id, at)
  }
  for (const p of existing as { campaign_id: string; scheduled_at: string; target_group_ids: string[] | null }[]) {
    const ids = p.target_group_ids ?? []
    const key = todayLocal(new Date(p.scheduled_at))
    usedPerDay.set(key, (usedPerDay.get(key) ?? 0) + ids.length)
    if (p.campaign_id === campaign.id) ids.forEach((id) => remember(id, p.scheduled_at))
  }
  for (const s of shares as { group_id: string; posted_at: string }[]) remember(s.group_id, s.posted_at)

  const planned = groupIds.length
    ? assignGroupTargets(rows, {
        groupIds,
        dailyLimit: settings.group_daily_limit,
        repeatDays: settings.group_repeat_days,
        usedPerDay,
        lastAssigned,
      })
    : rows.filter((r) => r.platform !== 'facebook_group')

  return { rows: planned, groupCount: groupIds.length }
}

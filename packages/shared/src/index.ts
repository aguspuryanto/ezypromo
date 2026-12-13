export const PLATFORMS = [
  'facebook',
  'instagram',
  'facebook_personal',
  'instagram_personal',
  'facebook_group',
  'olx',
  'rumah123',
] as const
export type Platform = (typeof PLATFORMS)[number]

/** Platform dengan API resmi yang didukung untuk autopublish. */
export const API_PLATFORMS: readonly Platform[] = ['facebook', 'instagram']
export const isApiPlatform = (p: Platform) => API_PLATFORMS.includes(p)

/**
 * Akun pribadi (profil Facebook, Instagram non-profesional): Meta tidak menyediakan API publikasi,
 * jadi diposting lewat "Kit Bagikan" (share sheet HP / salin caption + foto).
 */
export const PERSONAL_PLATFORMS: readonly Platform[] = ['facebook_personal', 'instagram_personal']

/** Platform yang memakai format caption & Kit Bagikan Facebook/Instagram. */
export const SOCIAL_PLATFORMS: readonly Platform[] = ['facebook', 'instagram', 'facebook_personal', 'instagram_personal']
export const isSocialPlatform = (p: Platform) => SOCIAL_PLATFORMS.includes(p)
export const isInstagramPlatform = (p: Platform) => p === 'instagram' || p === 'instagram_personal'

export const PLATFORM_LABEL: Record<Platform, string> = {
  facebook: 'Facebook Page',
  instagram: 'Instagram Bisnis',
  facebook_personal: 'Profil Facebook',
  instagram_personal: 'Instagram Pribadi',
  facebook_group: 'Grup Facebook',
  olx: 'OLX',
  rumah123: 'Rumah123',
}

export const PLATFORM_LINK: Record<Platform, string> = {
  facebook: 'https://www.facebook.com/',
  instagram: 'https://www.instagram.com/',
  facebook_personal: 'https://www.facebook.com/',
  instagram_personal: 'https://www.instagram.com/',
  facebook_group: 'https://www.facebook.com/groups/feed/',
  olx: 'https://www.olx.co.id/',
  rumah123: 'https://www.rumah123.com/',
}

export const CAMPAIGN_STATUSES = ['draft', 'active', 'paused', 'archived'] as const
export type CampaignStatus = (typeof CAMPAIGN_STATUSES)[number]

export const CAMPAIGN_STATUS_LABEL: Record<CampaignStatus, string> = {
  draft: 'Draf',
  active: 'Aktif',
  paused: 'Dijeda',
  archived: 'Diarsipkan',
}

export const POST_STATUSES = [
  'draft',
  'scheduled',
  'processing',
  'manual_required',
  'published',
  'failed',
  'cancelled',
] as const
export type PostStatus = (typeof POST_STATUSES)[number]

export const POST_STATUS_LABEL: Record<PostStatus, string> = {
  draft: 'Draf',
  scheduled: 'Terjadwal',
  processing: 'Diproses',
  manual_required: 'Perlu posting',
  published: 'Selesai',
  failed: 'Gagal',
  cancelled: 'Dibatalkan',
}

export interface Campaign {
  id: string
  owner_id: string
  name: string
  property_title: string
  location: string | null
  price_text: string | null
  contact_text: string | null
  description: string | null
  highlights: string | null
  hashtags: string | null
  property_type: PropertyType
  land_area_m2: number | null
  building_area_m2: number | null
  certificate: Certificate | null
  price_idr: number | null
  potentials: string | null
  closing_text: string | null
  contact_name: string | null
  contact_phone: string | null
  listing_label: string | null
  listing_url: string | null
  /** Slug halaman listing publik (/p/<slug>); null = halaman publik nonaktif. */
  public_slug?: string | null
  /** URL lengkap halaman listing publik, dihitung oleh API. */
  listing_page_url?: string | null
  /** Label grup Facebook sasaran; kosong = semua grup aktif. */
  group_tags?: string[]
  status: CampaignStatus
  created_at: string
  updated_at: string
}

export * from './property'
export * from './caption'
import type { Certificate, PropertyType } from './property'

export interface MediaAsset {
  id: string
  campaign_id: string
  storage_path: string
  public_url: string
  media_type: 'image' | 'video'
  alt_text: string | null
  sort_order: number
  created_at: string
}

export interface ScheduledPost {
  id: string
  campaign_id: string
  platform_account_id: string | null
  platform: Platform
  media_asset_id: string | null
  caption: string
  scheduled_at: string
  status: PostStatus
  attempts: number
  external_post_id: string | null
  /** Akun yang sudah berhasil diposting: { platform_account_id: external_post_id }. */
  published_targets?: Record<string, string>
  /** Tugas Grup Facebook: grup yang dijadwalkan. Null = jadwal lama (semua grup aktif). */
  target_group_ids?: string[] | null
  published_at: string | null
  last_error: string | null
  created_at: string
  campaigns?: { name: string }
  media_assets?: { public_url: string } | null
  group_post_shares?: GroupPostShare[]
}

/** Grup Facebook milik pengguna untuk posting berbantuan (tanpa API: salin, buka, tandai). */
export interface FacebookGroup {
  id: string
  name: string
  url: string
  active: boolean
  /** Label, mis. ["Gresik", "Tanah"]. */
  tags: string[]
  created_at: string
}

/** Pengaturan rotasi grup per pengguna. */
export interface GroupSettings {
  /** Maksimal grup per hari, dijumlah dari semua kampanye. */
  group_daily_limit: number
  /** Jeda minimal (hari) sebelum grup yang sama menerima kampanye yang sama lagi. */
  group_repeat_days: number
}

export const DEFAULT_GROUP_SETTINGS: GroupSettings = { group_daily_limit: 10, group_repeat_days: 7 }

export const GROUP_TAG_MAX = 10
export const GROUP_TAG_LENGTH = 30

/** Rapikan label: pisah koma, buang spasi berlebih, unik tanpa membedakan huruf besar/kecil, maks. 10. */
export function normalizeTags(input: string | readonly string[]): string[] {
  const parts = typeof input === 'string' ? input.split(',') : input
  const seen = new Set<string>()
  const out: string[] = []
  for (const raw of parts) {
    const tag = raw.trim().replace(/\s+/g, ' ').slice(0, GROUP_TAG_LENGTH)
    if (!tag || seen.has(tag.toLowerCase())) continue
    seen.add(tag.toLowerCase())
    out.push(tag)
  }
  return out.slice(0, GROUP_TAG_MAX)
}

/** Grup cocok dengan kampanye: kampanye tanpa label = semua grup; selain itu minimal satu label sama. */
export function groupMatchesTags(groupTags: readonly string[], campaignTags: readonly string[] | null | undefined): boolean {
  if (!campaignTags?.length) return true
  const wanted = new Set(campaignTags.map((t) => t.toLowerCase()))
  return groupTags.some((t) => wanted.has(t.toLowerCase()))
}

/**
 * Variasi caption untuk satu grup: angka "hari" untuk buildCaption sehingga grup berbeda dalam satu tugas
 * mendapat judul & kalimat pembuka berbeda (5 variasi), dan bergeser tiap tanggal.
 */
export function groupCaptionDay(scheduledAt: string, groupIndex: number): number {
  const dayNumber = Math.floor(new Date(scheduledAt).getTime() / 86_400_000)
  return ((dayNumber + groupIndex) % 5) + 1
}

export interface GroupPostShare {
  group_id: string
  posted_at: string
}

/** Jeda yang disarankan antar posting grup agar tidak beruntun. */
export const GROUP_POST_GAP_SECONDS = 60

/** URL grup Facebook yang valid: https://(www.|m.|web.)facebook.com/groups/<id atau slug> */
export const FACEBOOK_GROUP_URL_RE = /^https:\/\/(www\.|m\.|web\.)?facebook\.com\/groups\/[A-Za-z0-9._-]+\/?$/

/** Normalisasi URL grup ke bentuk https://www.facebook.com/groups/<id>, atau null jika tidak valid. */
export function normalizeFacebookGroupUrl(input: string): string | null {
  const trimmed = input.trim().replace(/^http:\/\//, 'https://').split(/[?#]/)[0]!
  const withScheme = /^https:\/\//.test(trimmed) ? trimmed : `https://${trimmed}`
  if (!FACEBOOK_GROUP_URL_RE.test(withScheme)) return null
  const slug = withScheme.replace(/\/$/, '').split('/groups/')[1]!
  return `https://www.facebook.com/groups/${slug}`
}

/** Nama awal dari URL grup (sudah dinormalisasi): ID angka -> "Grup 123…", slug -> slug-nya. */
export function defaultFacebookGroupName(url: string): string {
  const slug = url.replace(/\/$/, '').split('/groups/')[1] ?? url
  return (/^\d+$/.test(slug) ? `Grup ${slug}` : slug).slice(0, 200)
}

/** Batas jumlah URL per impor massal. */
export const GROUP_BULK_IMPORT_MAX = 100

export interface PlatformAccount {
  id: string
  platform: Platform
  account_label: string | null
  external_account_id: string | null
  connection_mode: 'api' | 'manual'
  status: 'not_connected' | 'connected' | 'expired' | 'error'
  created_at: string
}

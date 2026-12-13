export const PLATFORMS = ['facebook', 'instagram', 'facebook_personal', 'instagram_personal', 'olx', 'rumah123'] as const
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
  olx: 'OLX',
  rumah123: 'Rumah123',
}

export const PLATFORM_LINK: Record<Platform, string> = {
  facebook: 'https://www.facebook.com/',
  instagram: 'https://www.instagram.com/',
  facebook_personal: 'https://www.facebook.com/',
  instagram_personal: 'https://www.instagram.com/',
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
  created_at: string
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

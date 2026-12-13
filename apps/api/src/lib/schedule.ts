import { buildCaption, type Campaign, type Platform } from '@ezypromo/shared'
import { TZ, TZ_OFFSET } from '../env'

const TIMES = ['09:00', '12:30', '19:00']

/**
 * Rotasi kanal 4 harian. Akun pribadi (profil FB, IG pribadi) masing-masing sekali per 4 hari
 * agar teman/pengikut tidak merasa dibanjiri; kanal yang tidak dipilih pengguna disaring di buildSchedule.
 * Grup Facebook: satu tugas setiap hari; grup mana yang kebagian diatur rotasi (lib/groupRotation.ts).
 */
function platformsForDay(day: number): Platform[] {
  const daily: Platform[] = ['facebook_group']
  switch (day % 4) {
    case 1:
      return ['facebook', 'instagram', ...daily]
    case 2:
      return ['olx', 'facebook_personal', ...daily]
    case 3:
      return ['facebook', 'rumah123', ...daily]
    default:
      return ['instagram', 'instagram_personal', ...daily]
  }
}

/** Tanggal hari ini (YYYY-MM-DD) dalam zona waktu operasional. */
export function todayLocal(now = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now)
}

function addDays(isoDate: string, days: number): string {
  const [y, m, d] = isoDate.split('-').map(Number)
  return new Date(Date.UTC(y!, m! - 1, d! + days)).toISOString().slice(0, 10)
}

export interface ScheduleOptions {
  startDate?: string
  days?: number
  platforms?: Platform[]
  imageIds?: string[]
  now?: Date
}

export function buildSchedule(campaign: Campaign, opts: ScheduleOptions = {}) {
  const start = opts.startDate ?? todayLocal(opts.now)
  const days = opts.days ?? 30
  const now = opts.now ?? new Date()
  const allowed = opts.platforms ? new Set(opts.platforms) : null
  const images = opts.imageIds ?? []
  let imageIndex = 0

  const rows = []
  for (let i = 0; i < days; i++) {
    const day = i + 1
    const date = addDays(start, i)
    const selected = platformsForDay(day).filter((p) => !allowed || allowed.has(p))

    for (const [j, platform] of selected.entries()) {
      const time = TIMES[(day + j) % TIMES.length]
      const scheduledAt = new Date(`${date}T${time}:00${TZ_OFFSET}`)
      if (scheduledAt <= now) continue // slot yang sudah lewat dilewati

      rows.push({
        campaign_id: campaign.id,
        platform,
        platform_account_id: null, // publisher memilih semua akun terhubung saat terbit
        media_asset_id: images.length ? images[imageIndex++ % images.length]! : null,
        caption: buildCaption(campaign, day, platform),
        scheduled_at: scheduledAt.toISOString(),
        status: 'scheduled' as const,
        target_group_ids: null as string[] | null,
      })
    }
  }
  return rows
}

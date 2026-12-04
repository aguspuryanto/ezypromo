import type { PostStatus } from '@ezypromo/shared'

export const TZ = 'Asia/Jakarta'

const dateFmt = new Intl.DateTimeFormat('id-ID', { timeZone: TZ, day: '2-digit', month: 'short', year: 'numeric' })
const timeFmt = new Intl.DateTimeFormat('id-ID', { timeZone: TZ, hour: '2-digit', minute: '2-digit' })
const keyFmt = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' })

export const fmtDate = (iso: string) => dateFmt.format(new Date(iso))
export const fmtTime = (iso: string) => timeFmt.format(new Date(iso)).replace('.', ':')

/** Kunci tanggal YYYY-MM-DD dalam WIB. */
export const dateKey = (d: Date | string) => keyFmt.format(typeof d === 'string' ? new Date(d) : d)

export function addDaysKey(key: string, days: number): string {
  const [y, m, d] = key.split('-').map(Number)
  return new Date(Date.UTC(y!, m! - 1, d! + days)).toISOString().slice(0, 10)
}

export function pillClass(status: PostStatus): string {
  return (
    {
      scheduled: 'scheduled',
      processing: 'scheduled',
      manual_required: 'manual',
      published: 'done',
      failed: 'failed',
    } as Partial<Record<PostStatus, string>>
  )[status] ?? ''
}

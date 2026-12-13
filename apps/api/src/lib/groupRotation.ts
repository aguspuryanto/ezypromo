import { todayLocal } from './schedule'

/**
 * Rotasi grup Facebook untuk tugas harian 'facebook_group'.
 *
 * Aturan:
 * - Grup dipakai bergiliran (round-robin) sesuai urutan, sehingga semua grup kebagian merata.
 * - Grup yang sama tidak menerima kampanye yang sama lagi sebelum `repeatDays` hari (dihitung per tanggal WIB).
 * - Beban dibagi rata: tiap hari ± jumlah grup / repeatDays, agar tidak menumpuk di hari pertama.
 * - Total grup per tanggal, dijumlah dari semua kampanye, tidak melebihi `dailyLimit`.
 * - Tugas yang tidak kebagian grup sama sekali dibuang.
 */

export interface GroupTaskRow {
  platform: string
  scheduled_at: string
  target_group_ids?: string[] | null
}

export interface RotationInput {
  /** Grup sasaran (aktif & cocok label), berurutan. */
  groupIds: string[]
  dailyLimit: number
  repeatDays: number
  /** Jumlah grup yang sudah terpakai per tanggal WIB (YYYY-MM-DD) oleh tugas lain. */
  usedPerDay?: Map<string, number>
  /** Tanggal terakhir tiap grup menerima kampanye ini (dibagikan atau sudah dijadwalkan). */
  lastAssigned?: Map<string, string>
}

const dayIndex = (dateKey: string) => Math.floor(Date.parse(`${dateKey}T00:00:00Z`) / 86_400_000)

export function assignGroupTargets<T extends GroupTaskRow>(rows: T[], input: RotationInput): T[] {
  const { groupIds, dailyLimit, repeatDays } = input
  const used = new Map(input.usedPerDay ?? [])
  const last = new Map<string, number>()
  for (const [id, at] of input.lastAssigned ?? []) last.set(id, dayIndex(todayLocal(new Date(at))))

  const tasks = rows
    .filter((r) => r.platform === 'facebook_group')
    .sort((a, b) => a.scheduled_at.localeCompare(b.scheduled_at))
  const dropped = new Set<T>()
  let pointer = 0
  // Rata-rata grup per hari agar setiap grup kebagian sekali per siklus repeatDays.
  const perDay = Math.max(1, Math.ceil(groupIds.length / Math.max(1, repeatDays)))

  for (const row of tasks) {
    const key = todayLocal(new Date(row.scheduled_at))
    const today = dayIndex(key)
    const capacity = Math.min(perDay, dailyLimit - (used.get(key) ?? 0))
    const picked: string[] = []
    const start = pointer

    for (let k = 0; k < groupIds.length && picked.length < capacity; k++) {
      const idx = (start + k) % groupIds.length
      const id = groupIds[idx]!
      const prev = last.get(id)
      if (prev !== undefined && today - prev < repeatDays) continue
      picked.push(id)
      last.set(id, today)
      pointer = idx + 1
    }

    if (!picked.length) {
      dropped.add(row)
      continue
    }
    row.target_group_ids = picked
    used.set(key, (used.get(key) ?? 0) + picked.length)
  }

  return rows.filter((r) => !dropped.has(r))
}

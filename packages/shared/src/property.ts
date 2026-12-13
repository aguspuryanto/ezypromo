/** Jenis properti, legalitas, dan formatter angka gaya Indonesia. */

export const PROPERTY_TYPES = ['tanah', 'kavling', 'rumah', 'ruko', 'gudang', 'apartemen', 'villa', 'komersial'] as const
export type PropertyType = (typeof PROPERTY_TYPES)[number]

export const PROPERTY_TYPE_LABEL: Record<PropertyType, string> = {
  tanah: 'Tanah',
  kavling: 'Kavling',
  rumah: 'Rumah',
  ruko: 'Ruko',
  gudang: 'Gudang',
  apartemen: 'Apartemen',
  villa: 'Villa',
  komersial: 'Bangunan komersial',
}

/** Jenis yang dipromosikan sebagai lahan (pakai frasa "lahan luas"). */
export const isLandType = (t: PropertyType) => t === 'tanah' || t === 'kavling'

export const CERTIFICATES = ['SHM', 'HGB', 'SHMSRS', 'AJB', 'PPJB', 'PETOK_D'] as const
export type Certificate = (typeof CERTIFICATES)[number]

export const CERTIFICATE_LABEL: Record<Certificate, string> = {
  SHM: 'Sertifikat Hak Milik (SHM)',
  HGB: 'Hak Guna Bangunan (HGB)',
  SHMSRS: 'Sertifikat Hak Milik Satuan Rumah Susun (SHMSRS)',
  AJB: 'Akta Jual Beli (AJB)',
  PPJB: 'Perjanjian Pengikatan Jual Beli (PPJB)',
  PETOK_D: 'Petok D / Girik',
}

/** Singkatan untuk kalimat, mis. "legalitas SHM". */
export const CERTIFICATE_SHORT: Record<Certificate, string> = {
  SHM: 'SHM',
  HGB: 'HGB',
  SHMSRS: 'SHMSRS',
  AJB: 'AJB',
  PPJB: 'PPJB',
  PETOK_D: 'Petok D',
}

const intFmt = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 0 })
const decFmt = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 2 })

/** 2300000000 -> "Rp2.300.000.000" */
export const formatRupiah = (n: number) => `Rp${intFmt.format(Math.round(n))}`

/** 2300000000 -> "2,3 Miliar"; 850000000 -> "850 Juta"; 1500000000000 -> "1,5 Triliun" */
export function priceInWords(n: number): string {
  if (n >= 1e12) return `${decFmt.format(n / 1e12)} Triliun`
  if (n >= 1e9) return `${decFmt.format(n / 1e9)} Miliar`
  if (n >= 1e6) return `${decFmt.format(n / 1e6)} Juta`
  return intFmt.format(n)
}

/** 15000 -> "15.000 m²" */
export const formatArea = (m2: number) => `${decFmt.format(m2)} m²`

/** 15000 -> "1,5 hektare"; null jika < 1 ha */
export const hectares = (m2: number) => (m2 >= 10_000 ? `${decFmt.format(m2 / 10_000)} hektare` : null)

/** Harga per m², dibulatkan: 2300000000 / 15000 -> 153333 */
export const pricePerM2 = (price: number, m2: number) => Math.round(price / m2)

/** Ambil angka dari input bebas: "Rp2.300.000.000" -> 2300000000 */
export function parseNumber(input: string | number | null | undefined): number | null {
  if (input === null || input === undefined || input === '') return null
  if (typeof input === 'number') return Number.isFinite(input) ? input : null
  const digits = input.replace(/[^\d,]/g, '').replace(',', '.')
  const n = Number(digits)
  return digits && Number.isFinite(n) ? n : null
}

/** Nomor untuk tautan wa.me: "0822-4449-2100" -> "6282244492100"; null jika tidak terlihat seperti nomor HP. */
export function whatsappNumber(phone: string | null | undefined): string | null {
  let d = (phone ?? '').replace(/\D/g, '')
  if (d.startsWith('0')) d = `62${d.slice(1)}`
  else if (d.startsWith('8')) d = `62${d}`
  return /^62\d{8,13}$/.test(d) ? d : null
}

/** Slug URL dari judul: "Tanah 15.000 m² Menganti" -> "tanah-15-000-m-menganti". */
export function slugify(text: string): string {
  return text
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80)
    .replace(/-+$/g, '')
}

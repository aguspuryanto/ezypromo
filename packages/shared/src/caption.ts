/**
 * Generator caption mengikuti docs/template.md.
 * Dipakai backend (saat membuat jadwal) dan frontend (preview di form kampanye).
 */
import type { Campaign, Platform } from './index'
import {
  CERTIFICATE_LABEL,
  CERTIFICATE_SHORT,
  PROPERTY_TYPE_LABEL,
  formatArea,
  formatRupiah,
  hectares,
  isLandType,
  priceInWords,
  pricePerM2,
} from './property'

export type CaptionCampaign = Pick<
  Campaign,
  | 'property_title'
  | 'property_type'
  | 'location'
  | 'land_area_m2'
  | 'building_area_m2'
  | 'certificate'
  | 'price_idr'
  | 'price_text'
  | 'description'
  | 'highlights'
  | 'potentials'
  | 'closing_text'
  | 'contact_name'
  | 'contact_phone'
  | 'contact_text'
  | 'listing_label'
  | 'listing_url'
  | 'hashtags'
>

const INSTAGRAM_MAX = 2200
const DEFAULT_TAGS = '#PropertiDijual #InvestasiProperti #Properti'

const lines = (text: string | null | undefined) =>
  (text ?? '')
    .split(/\r?\n/)
    .map((l) => l.trim().replace(/^[-•*]\s*/, ''))
    .filter(Boolean)

/** "Menganti, Gresik, Jawa Timur" -> "Menganti, Gresik" (untuk judul). */
function shortLocation(location: string | null): string {
  const parts = (location ?? '').split(',').map((p) => p.trim()).filter(Boolean)
  return parts.slice(0, 2).join(', ')
}

function headlines(c: CaptionCampaign): string[] {
  const loc = shortLocation(c.location).toUpperCase()
  const type = PROPERTY_TYPE_LABEL[c.property_type].toUpperCase()
  const at = loc ? ` DI ${loc}` : ''
  const area = c.land_area_m2 ? ` ${formatArea(c.land_area_m2).toUpperCase()}` : ''
  const cert = c.certificate ? ` ${CERTIFICATE_SHORT[c.certificate]}` : ''
  return [
    `PELUANG INVESTASI PROPERTI${at}!`,
    `DIJUAL ${type}${area}${at}!`,
    `KESEMPATAN EMAS: ${type}${cert}${at}!`,
    `ASET PROPERTI STRATEGIS${at}!`,
    `INVESTASI ${type}${at} DENGAN HARGA MENARIK!`,
  ]
}

function hooks(c: CaptionCampaign): string[] {
  const subject = isLandType(c.property_type) ? 'lahan luas' : 'properti'
  return [
    `Sedang mencari ${subject} untuk investasi maupun pengembangan bisnis?`,
    'Butuh aset properti dengan legalitas jelas dan lokasi strategis?',
    'Ingin mengamankan aset jangka panjang dengan nilai yang terus berkembang?',
    'Sedang mempertimbangkan lokasi baru untuk usaha atau hunian?',
    'Mencari properti dengan harga per meter yang kompetitif?',
  ]
}

function intro(c: CaptionCampaign): string {
  if (c.description?.trim()) return c.description.trim()
  const noun = PROPERTY_TYPE_LABEL[c.property_type].toLowerCase()
  const where = c.location ? ` di kawasan ${c.location}` : ''
  if (c.land_area_m2) {
    const ha = hectares(c.land_area_m2)
    return `Inilah kesempatan memiliki ${noun} seluas ${formatArea(c.land_area_m2)}${ha ? ` (${ha})` : ''}${where}.`
  }
  return `Inilah kesempatan memiliki ${c.property_title}${where}.`
}

function priceLine(c: CaptionCampaign): string | null {
  if (c.price_idr) return `${formatRupiah(c.price_idr)} (${priceInWords(c.price_idr)})`
  return c.price_text?.trim() || null
}

function specs(c: CaptionCampaign): string[] {
  const price = priceLine(c)
  return [
    c.land_area_m2 ? `Luas tanah: ${formatArea(c.land_area_m2)}` : null,
    c.building_area_m2 ? `Luas bangunan: ${formatArea(c.building_area_m2)}` : null,
    c.certificate ? `Legalitas: ${CERTIFICATE_LABEL[c.certificate]}` : null,
    c.location ? `Lokasi: ${c.location}` : null,
    price ? `Harga penawaran: ${price}` : null,
    ...lines(c.highlights),
  ].filter((l): l is string => Boolean(l))
}

function closing(c: CaptionCampaign): string {
  if (c.closing_text?.trim()) return c.closing_text.trim()
  const subject = isLandType(c.property_type) ? 'Lahan luas' : `${PROPERTY_TYPE_LABEL[c.property_type]} ini`
  const legal = c.certificate ? ` dengan legalitas ${CERTIFICATE_SHORT[c.certificate]}` : ''
  return `${subject}${legal} yang menarik untuk dipertimbangkan sebagai aset investasi maupun pengembangan usaha.`
}

function contactLines(c: CaptionCampaign): string[] {
  const named = [c.contact_name?.trim(), c.contact_phone?.trim()].filter((l): l is string => Boolean(l))
  if (named.length) return named
  return c.contact_text?.trim() ? [c.contact_text.trim()] : []
}

/** Blok inti yang sama untuk semua platform: spesifikasi, potensi, harga per m². */
function body(c: CaptionCampaign): string[] {
  const out: string[] = []
  const spec = specs(c)
  if (spec.length) out.push('SPESIFIKASI PROPERTI:', ...spec.map((s) => `- ${s}`))
  const pot = lines(c.potentials)
  if (pot.length) out.push('POTENSI PENGEMBANGAN:', ...pot.map((p) => `- ${p}`))
  if (c.price_idr && c.land_area_m2) {
    out.push(`HARGA SETARA ± ${formatRupiah(pricePerM2(c.price_idr, c.land_area_m2))}/m²`)
  }
  return out
}

/**
 * Caption per hari & platform.
 * - Facebook/Instagram: format lengkap template (judul, CTA, link listing, hashtag). Hari ke-1 = template.
 * - OLX/Rumah123: deskripsi listing tanpa judul kapital, link eksternal, dan hashtag.
 */
export function buildCaption(c: CaptionCampaign, day: number, platform: Platform): string {
  const i = (day - 1) % 5
  const contact = contactLines(c)

  if (platform === 'olx' || platform === 'rumah123') {
    return [
      intro(c),
      '',
      ...body(c),
      '',
      closing(c),
      ...(contact.length ? ['', `Hubungi: ${contact.join(' • ')}`] : []),
    ]
      .join('\n')
      .trim()
  }

  const listing = c.listing_url?.trim()
    ? ['Detail properti:', `Lihat listing${c.listing_label?.trim() ? ` ${c.listing_label.trim()}` : ''} -> ${c.listing_url.trim()}`]
    : []

  const caption = [
    headlines(c)[i],
    '',
    hooks(c)[i],
    '',
    intro(c),
    '',
    ...body(c),
    '',
    closing(c),
    ...(contact.length ? ['TERTARIK? HUBUNGI SAYA SEKARANG!', ...contact] : []),
    ...listing,
    '',
    c.hashtags?.trim() || DEFAULT_TAGS,
  ].join('\n')

  const isInstagram = platform === 'instagram' || platform === 'instagram_personal'
  return isInstagram ? caption.slice(0, INSTAGRAM_MAX) : caption
}

/** Isi halaman listing publik, disusun dari data yang sama dengan caption. */
export function listingContent(c: CaptionCampaign) {
  const pot = lines(c.potentials)
  return {
    title: c.property_title,
    typeLabel: PROPERTY_TYPE_LABEL[c.property_type],
    price: priceLine(c),
    pricePerM2: c.price_idr && c.land_area_m2 ? `± ${formatRupiah(pricePerM2(c.price_idr, c.land_area_m2))}/m²` : null,
    intro: intro(c),
    specs: specs(c),
    potentials: pot,
    closing: closing(c),
    contact: contactLines(c),
  }
}

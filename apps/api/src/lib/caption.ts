import { isApiPlatform, type Campaign, type Platform } from '@ezypromo/shared'

const INSTAGRAM_MAX = 2200

type CaptionSource = Pick<
  Campaign,
  'property_title' | 'location' | 'price_text' | 'contact_text' | 'description' | 'highlights' | 'hashtags'
>

function hooks(location: string | null): string[] {
  const loc = location?.trim()
  return [
    loc ? `Peluang properti di ${loc}.` : 'Peluang properti pilihan untuk Anda.',
    'Sedang mencari aset properti untuk investasi?',
    loc ? `Kesempatan pengembangan properti di kawasan ${loc}.` : 'Kesempatan pengembangan properti yang menjanjikan.',
    'Pertimbangkan properti ini untuk rencana bisnis Anda.',
    'Cari lokasi untuk hunian, investasi, atau usaha?',
  ]
}

const toLines = (text: string | null) =>
  (text ?? '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)

const compact = (parts: (string | null | undefined | false)[]) =>
  parts.filter((p): p is string => typeof p === 'string')

/** Caption per hari & platform. Sosial media: gaya promosi; marketplace: gaya listing. */
export function buildCaption(c: CaptionSource, day: number, platform: Platform): string {
  const highlights = toLines(c.highlights)

  if (!isApiPlatform(platform)) {
    return compact([
      `${c.property_title}${c.location ? ` — ${c.location}` : ''}`,
      c.description,
      ...highlights.map((h) => `- ${h}`),
      c.price_text && `Harga: ${c.price_text}`,
      c.contact_text && `Hubungi: ${c.contact_text}`,
    ]).join('\n')
  }

  const hookList = hooks(c.location)
  const hook = hookList[(day - 1) % hookList.length]
  const body = compact([
    hook,
    '',
    `${c.property_title}.`,
    c.location && `📍 ${c.location}`,
    ...highlights.map((h) => `✅ ${h}`),
    c.price_text && `💰 ${c.price_text}`,
    '',
    c.description,
    '',
    c.contact_text && `Hubungi ${c.contact_text} untuk informasi dan jadwal survei.`,
  ])
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()

  const tags = c.hashtags?.trim() || '#Properti #InvestasiProperti #PropertiDijual'
  const caption = `${body}\n\n${tags}`
  return platform === 'instagram' ? caption.slice(0, INSTAGRAM_MAX) : caption
}

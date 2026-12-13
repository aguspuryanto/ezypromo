import { listingContent, whatsappNumber, type Campaign, type MediaAsset } from '@ezypromo/shared'
import { Hono } from 'hono'
import { listingPageUrl } from '../lib/listing'
import { supabase } from '../lib/supabase'

/**
 * Halaman listing publik /p/:slug (tanpa login), dirender di server agar tag Open Graph terbaca
 * oleh Facebook/WhatsApp saat link dibagikan ke profil, grup, atau chat.
 * Hanya kampanye yang halaman publiknya diaktifkan pemilik (public_slug terisi) dan tidak diarsipkan.
 */

const esc = (v: unknown) =>
  String(v ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]!)

const SECURITY_HEADERS = {
  'Content-Security-Policy':
    "default-src 'none'; img-src * data:; media-src *; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
}

const STYLE = `
*{box-sizing:border-box}body{margin:0;font:16px/1.55 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;color:#1b2533;background:#eef2f7}
.wrap{max-width:760px;margin:0 auto;padding:0 0 96px}
.gallery{display:flex;overflow-x:auto;scroll-snap-type:x mandatory;gap:6px;background:#0f2443}
.gallery img,.gallery video{flex:0 0 100%;width:100%;aspect-ratio:4/3;object-fit:cover;scroll-snap-align:center;display:block;background:#0f2443}
.count{font-size:13px;color:#5b6b80;padding:8px 18px 0}
.card{background:#fff;margin:12px;border-radius:16px;padding:20px 18px;box-shadow:0 1px 3px #0f244314}
.tag{display:inline-block;font-size:12px;font-weight:600;letter-spacing:.02em;text-transform:uppercase;color:#12305a;background:#e3ebf6;border-radius:999px;padding:3px 10px}
h1{font-size:23px;line-height:1.25;margin:10px 0 4px}
.loc{color:#5b6b80;margin:0}
.price{font-size:26px;font-weight:700;color:#12305a;margin:14px 0 0}
.per{color:#5b6b80;font-size:14px}
h2{font-size:15px;text-transform:uppercase;letter-spacing:.04em;color:#5b6b80;margin:0 0 8px}
ul{margin:0;padding-left:20px}li{margin:3px 0}
p{margin:0 0 10px}
.src a{color:#12305a;font-weight:600}
.cta{position:fixed;left:0;right:0;bottom:0;background:#fff;border-top:1px solid #dde4ee;padding:10px 12px calc(10px + env(safe-area-inset-bottom))}
.cta .in{max-width:760px;margin:0 auto;display:flex;gap:8px}
.btn{flex:1;display:block;text-align:center;text-decoration:none;font-weight:700;border-radius:12px;padding:13px 10px}
.wa{background:#1fa855;color:#fff}.tel{background:#e3ebf6;color:#12305a;flex:0 0 34%}
.contact{color:#1b2533;font-weight:600;padding:4px 2px}
footer{text-align:center;color:#8a97a8;font-size:12px;margin:18px 0}
`

function notFound() {
  return `<!doctype html><html lang="id"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>Listing tidak tersedia</title><style>${STYLE}</style></head><body><main class="wrap"><section class="card"><h1>Listing tidak tersedia</h1><p class="loc">Properti ini mungkin sudah terjual atau halamannya dinonaktifkan oleh pemasang iklan.</p></section></main></body></html>`
}

export function renderListing(c: Campaign, media: MediaAsset[], pageUrl: string) {
  const L = listingContent(c)
  const images = media.filter((m) => m.media_type === 'image')
  const ogImage = images[0]?.public_url
  const description = [L.price, c.location, L.specs.find((s) => s.startsWith('Luas'))].filter(Boolean).join(' • ')
  const wa = whatsappNumber(c.contact_phone)
  const waText = `Halo${c.contact_name ? ` ${c.contact_name}` : ''}, saya tertarik dengan ${c.property_title} (${pageUrl})`
  const contactLine = L.contact.join(' • ')

  const gallery = media.length
    ? `<div class="gallery">${media
        .map((m, i) =>
          m.media_type === 'image'
            ? `<img src="${esc(m.public_url)}" alt="${esc(m.alt_text || `${c.property_title} — foto ${i + 1}`)}" ${i ? 'loading="lazy"' : ''}>`
            : `<video src="${esc(m.public_url)}" controls preload="metadata" playsinline></video>`,
        )
        .join('')}</div>${media.length > 1 ? `<div class="count">${media.length} foto/video — geser untuk melihat</div>` : ''}`
    : ''

  const list = (title: string, items: string[]) =>
    items.length ? `<section class="card"><h2>${esc(title)}</h2><ul>${items.map((i) => `<li>${esc(i)}</li>`).join('')}</ul></section>` : ''

  const cta = wa
    ? `<a class="btn wa" href="https://wa.me/${wa}?text=${encodeURIComponent(waText)}" rel="noopener">Chat WhatsApp</a>` +
      (c.contact_phone ? `<a class="btn tel" href="tel:${esc(c.contact_phone.replace(/[^\d+]/g, ''))}">Telepon</a>` : '')
    : contactLine
      ? `<div class="contact">Hubungi: ${esc(contactLine)}</div>`
      : ''

  return `<!doctype html>
<html lang="id"><head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(c.property_title)}</title>
<meta name="description" content="${esc(description || L.intro)}">
<link rel="canonical" href="${esc(pageUrl)}">
<meta property="og:type" content="website">
<meta property="og:url" content="${esc(pageUrl)}">
<meta property="og:title" content="${esc(c.property_title)}">
<meta property="og:description" content="${esc(description || L.intro)}">
${ogImage ? `<meta property="og:image" content="${esc(ogImage)}">` : ''}
<meta property="og:locale" content="id_ID">
<meta name="twitter:card" content="${ogImage ? 'summary_large_image' : 'summary'}">
<style>${STYLE}</style>
</head><body><main class="wrap">
${gallery}
<section class="card">
<span class="tag">Dijual • ${esc(L.typeLabel)}</span>
<h1>${esc(c.property_title)}</h1>
${c.location ? `<p class="loc">${esc(c.location)}</p>` : ''}
${L.price ? `<p class="price">${esc(L.price)}</p>` : ''}
${L.pricePerM2 ? `<div class="per">Setara ${esc(L.pricePerM2)}</div>` : ''}
</section>
<section class="card"><p>${esc(L.intro)}</p><p>${esc(L.closing)}</p>${
    contactLine ? `<p><b>Kontak:</b> ${esc(contactLine)}</p>` : ''
  }${
    c.listing_url
      ? `<p class="src"><a href="${esc(c.listing_url)}" rel="noopener nofollow" target="_blank">Lihat listing${c.listing_label ? ` ${esc(c.listing_label)}` : ''} ↗</a></p>`
      : ''
  }</section>
${list('Spesifikasi', L.specs)}
${list('Potensi pengembangan', L.potentials)}
<footer>Dipromosikan dengan EzyPromo</footer>
</main>
${cta ? `<div class="cta"><div class="in">${cta}</div></div>` : ''}
</body></html>`
}

export const listing = new Hono().get('/:slug', async (c) => {
  const slug = c.req.param('slug').toLowerCase()
  const { data: campaign } = await supabase
    .from('campaigns')
    .select('*')
    .eq('public_slug', slug)
    .neq('status', 'archived')
    .maybeSingle()

  if (!campaign) return c.html(notFound(), 404, SECURITY_HEADERS)

  const { data: media } = await supabase
    .from('media_assets')
    .select('*')
    .eq('campaign_id', campaign.id)
    .order('sort_order')

  return c.html(renderListing(campaign as Campaign, (media ?? []) as MediaAsset[], listingPageUrl(slug)!), 200, {
    ...SECURITY_HEADERS,
    'Cache-Control': 'public, max-age=300, s-maxage=300',
  })
})

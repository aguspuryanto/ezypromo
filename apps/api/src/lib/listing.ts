import { env } from '../env'

/**
 * Basis URL halaman listing publik (/p/<slug>).
 * - Vercel: API_PUBLIC_URL = https://<domain>/api  -> https://<domain> (rewrite /p/* ke service api)
 * - Lokal / self-hosted: API_PUBLIC_URL = http://localhost:8787 -> dipakai apa adanya
 * Bisa ditimpa dengan LISTING_BASE_URL.
 */
export function listingBaseUrl(): string {
  const base = env.LISTING_BASE_URL || env.API_PUBLIC_URL.replace(/\/api\/?$/, '')
  return base.replace(/\/$/, '')
}

export const listingPageUrl = (slug: string | null | undefined) => (slug ? `${listingBaseUrl()}/p/${slug}` : null)

/** Tambahkan listing_page_url ke baris kampanye. */
export function withListingUrl<T extends { public_slug?: string | null }>(row: T): T & { listing_page_url: string | null } {
  return { ...row, listing_page_url: listingPageUrl(row.public_slug) }
}

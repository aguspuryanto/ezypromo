import { env } from '../env'

/** Integrasi resmi Meta Graph API: Facebook Pages + Instagram Content Publishing. */

/** Use case Meta App: "Manage everything on your Page". */
export const FACEBOOK_PAGE_SCOPES = ['pages_show_list', 'pages_read_engagement', 'pages_manage_posts', 'business_management']

/** Use case Meta App: "Manage messaging & content on Instagram" (Instagram API with Facebook Login). */
export const INSTAGRAM_SCOPES = ['instagram_basic', 'instagram_content_publish']

export const metaScopes = () => [...FACEBOOK_PAGE_SCOPES, ...(env.META_ENABLE_INSTAGRAM ? INSTAGRAM_SCOPES : [])]

export class MetaError extends Error {
  constructor(
    message: string,
    public response?: unknown,
  ) {
    super(message)
  }

  /** Kode 190 (OAuthException): token kedaluwarsa/dicabut, mis. user ganti password. Retry tidak akan membantu. */
  get isTokenInvalid(): boolean {
    return (this.response as any)?.error?.code === 190
  }
}

const graphUrl = (path: string, params: Record<string, string> = {}) => {
  const url = new URL(`https://graph.facebook.com/${env.META_GRAPH_VERSION}${path}`)
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v)
  return url.toString()
}

async function graph<T = any>(url: string, body?: Record<string, string>): Promise<T> {
  const res = await fetch(url, body ? { method: 'POST', body: new URLSearchParams(body) } : undefined)
  const json: any = await res.json().catch(() => ({}))
  if (!res.ok || json?.error) throw new MetaError(json?.error?.message ?? `Meta HTTP ${res.status}`, json)
  return json as T
}

export function buildAuthUrl(state: string): string {
  const url = new URL(`https://www.facebook.com/${env.META_GRAPH_VERSION}/dialog/oauth`)
  url.searchParams.set('client_id', env.META_APP_ID)
  url.searchParams.set('redirect_uri', env.META_REDIRECT_URI)
  url.searchParams.set('state', state)
  url.searchParams.set('response_type', 'code')
  if (env.META_LOGIN_CONFIG_ID) {
    // Facebook Login for Business: permission ditentukan oleh configuration di dashboard Meta.
    url.searchParams.set('config_id', env.META_LOGIN_CONFIG_ID)
  } else {
    url.searchParams.set('scope', metaScopes().join(','))
  }
  return url.toString()
}

/** Tukar code -> user token jangka pendek -> user token jangka panjang. */
export async function exchangeCodeForLongLivedToken(code: string): Promise<string> {
  const short = await graph<{ access_token: string }>(
    graphUrl('/oauth/access_token', {
      client_id: env.META_APP_ID,
      client_secret: env.META_APP_SECRET,
      redirect_uri: env.META_REDIRECT_URI,
      code,
    }),
  )
  const long = await graph<{ access_token: string }>(
    graphUrl('/oauth/access_token', {
      grant_type: 'fb_exchange_token',
      client_id: env.META_APP_ID,
      client_secret: env.META_APP_SECRET,
      fb_exchange_token: short.access_token,
    }),
  )
  return long.access_token
}

export interface MetaPage {
  id: string
  name: string
  access_token: string
  instagram_business_account?: { id: string; username?: string }
}

/** Page token yang diturunkan dari long-lived user token tidak kedaluwarsa. */
export async function listPages(userToken: string): Promise<MetaPage[]> {
  const res = await graph<{ data: MetaPage[] }>(
    graphUrl('/me/accounts', {
      fields: 'id,name,access_token,instagram_business_account{id,username}',
      access_token: userToken,
    }),
  )
  return res.data ?? []
}

export async function publishFacebook(pageId: string, pageToken: string, caption: string, imageUrl?: string | null) {
  if (imageUrl) {
    const res = await graph<{ id: string; post_id?: string }>(graphUrl(`/${pageId}/photos`), {
      url: imageUrl,
      caption,
      access_token: pageToken,
    })
    return { id: res.post_id ?? res.id, raw: res }
  }
  const res = await graph<{ id: string }>(graphUrl(`/${pageId}/feed`), { message: caption, access_token: pageToken })
  return { id: res.id, raw: res }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

export async function publishInstagram(igUserId: string, pageToken: string, caption: string, imageUrl: string) {
  const container = await graph<{ id: string }>(graphUrl(`/${igUserId}/media`), {
    image_url: imageUrl,
    caption,
    access_token: pageToken,
  })

  // Tunggu container siap (biasanya instan untuk gambar).
  for (let i = 0; i < 10; i++) {
    const status = await graph<{ status_code?: string }>(
      graphUrl(`/${container.id}`, { fields: 'status_code', access_token: pageToken }),
    )
    if (!status.status_code || status.status_code === 'FINISHED') break
    if (status.status_code === 'ERROR' || status.status_code === 'EXPIRED')
      throw new MetaError(`Container Instagram ${status.status_code}`, status)
    await sleep(3000)
  }

  const res = await graph<{ id: string }>(graphUrl(`/${igUserId}/media_publish`), {
    creation_id: container.id,
    access_token: pageToken,
  })
  return { id: res.id, raw: res }
}

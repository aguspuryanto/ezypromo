type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'

export function errorMessage(e: unknown): string {
  const err = e as { data?: { error?: unknown }; message?: string }
  const apiError = err?.data?.error
  if (typeof apiError === 'string') return apiError
  if (apiError && typeof apiError === 'object' && 'issues' in apiError) {
    const issues = (apiError as { issues: { message: string }[] }).issues
    return issues.map((i) => i.message).join(', ')
  }
  return err?.message ?? 'Terjadi kesalahan'
}

/** Klien API Hono dengan JWT Supabase pada header Authorization. */
export function useApi() {
  const { $supabase } = useNuxtApp()
  const base = useRuntimeConfig().public.apiBase

  async function authHeaders(): Promise<Record<string, string>> {
    const { data } = await $supabase.auth.getSession()
    const token = data.session?.access_token
    return token ? { Authorization: `Bearer ${token}` } : {}
  }

  async function api<T>(
    path: string,
    opts: { method?: Method; body?: unknown; query?: Record<string, string | undefined> } = {},
  ): Promise<T> {
    const options: Record<string, unknown> = {
      baseURL: base,
      method: opts.method ?? 'GET',
      body: opts.body,
      query: opts.query,
      headers: await authHeaders(),
      onResponseError({ response }: { response: Response }) {
        if (response.status === 401) navigateTo('/login')
      },
    }
    return (await $fetch(path, options)) as T
  }

  /** Unduh file (mis. CSV) yang butuh header Authorization. */
  async function download(path: string, filename: string) {
    // base bisa absolut (dev: http://localhost:8787) atau relatif (Vercel: /api)
    const target = new URL(base.replace(/\/$/, '') + path, window.location.origin)
    const res = await fetch(target, { headers: await authHeaders() })
    if (!res.ok) throw new Error(`Gagal mengunduh (${res.status})`)
    const blobUrl = URL.createObjectURL(await res.blob())
    const a = document.createElement('a')
    a.href = blobUrl
    a.download = filename
    a.click()
    URL.revokeObjectURL(blobUrl)
  }

  return { api, download }
}

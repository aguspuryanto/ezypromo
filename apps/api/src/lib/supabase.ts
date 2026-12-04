import { createClient } from '@supabase/supabase-js'
import { HTTPException } from 'hono/http-exception'
import { env } from '../env'

/**
 * Klien service-role: hanya dipakai di server.
 * Query tabel & RPC diarahkan ke schema aplikasi (default `ezypromo`); Auth & Storage tidak terpengaruh.
 */
export const supabase = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
  db: { schema: env.SUPABASE_DB_SCHEMA },
})

type Result<T> = { data: T; error: { message: string } | null }

/** Untuk query yang hasilnya boleh kosong (maybeSingle, delete/insert tanpa select). */
export function checkMaybe<T>(res: Result<T>): T {
  if (res.error) throw new HTTPException(500, { message: res.error.message })
  return res.data
}

/** Untuk query list/single/select: lempar jika gagal atau data kosong. */
export function check<T>(res: Result<T>): NonNullable<T> {
  const data = checkMaybe(res)
  if (data === null || data === undefined) throw new HTTPException(500, { message: 'Data tidak ditemukan' })
  return data
}

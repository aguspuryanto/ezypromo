import { Hono } from 'hono'
import { env } from '../env'
import { safeEqual } from '../lib/crypto'
import { runDuePosts } from '../services/publisher'

/** Endpoint untuk Supabase Cron (pg_net). Dilindungi header x-cron-secret. */
export const internal = new Hono().post('/run-due', async (c) => {
  const secret = c.req.header('x-cron-secret') ?? ''
  if (!safeEqual(secret, env.CRON_SECRET)) return c.json({ error: 'Forbidden' }, 403)
  return c.json(await runDuePosts())
})

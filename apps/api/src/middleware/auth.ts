import { createMiddleware } from 'hono/factory'
import { supabase } from '../lib/supabase'

export type AppEnv = { Variables: { userId: string } }

/** Verifikasi JWT Supabase Auth dari header Authorization: Bearer <token>. */
export const requireAuth = createMiddleware<AppEnv>(async (c, next) => {
  const header = c.req.header('Authorization')
  const token = header?.startsWith('Bearer ') ? header.slice(7) : null
  if (!token) return c.json({ error: 'Unauthorized' }, 401)

  const { data, error } = await supabase.auth.getUser(token)
  if (error || !data.user) return c.json({ error: 'Unauthorized' }, 401)

  c.set('userId', data.user.id)
  await next()
})

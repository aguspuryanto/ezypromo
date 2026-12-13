import { Hono } from 'hono'
import { cors } from 'hono/cors'
import { HTTPException } from 'hono/http-exception'
import { logger } from 'hono/logger'
import { secureHeaders } from 'hono/secure-headers'
import { env } from './env'
import { campaigns } from './routes/campaigns'
import { groups } from './routes/groups'
import { internal } from './routes/internal'
import { listing } from './routes/listing'
import { media } from './routes/media'
import { platforms } from './routes/platforms'
import { posts } from './routes/posts'

export const app = new Hono()
  .use('*', logger())
  .use('*', secureHeaders())
  .use(
    '*',
    cors({
      origin: env.WEB_ORIGIN,
      allowHeaders: ['Authorization', 'Content-Type'],
      allowMethods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      exposeHeaders: ['Content-Disposition'],
    }),
  )
  .get('/health', (c) => c.json({ ok: true }))
  .route('/campaigns', campaigns)
  .route('/', media)
  .route('/posts', posts)
  .route('/platforms', platforms)
  .route('/groups', groups)
  .route('/internal', internal)
  // Halaman listing publik. Di Vercel juga dipasang di /p (lihat src/vercel.ts) agar URL-nya https://<domain>/p/<slug>.
  .route('/p', listing)

app.notFound((c) => c.json({ error: 'Not found' }, 404))

app.onError((err, c) => {
  if (err instanceof HTTPException) return c.json({ error: err.message }, err.status)
  console.error(err)
  return c.json({ error: 'Terjadi kesalahan pada server' }, 500)
})

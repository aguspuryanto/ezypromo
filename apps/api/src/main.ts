import { serve } from '@hono/node-server'
import { app } from './app'
import { env } from './env'

serve({ fetch: app.fetch, port: env.PORT }, (info) => {
  console.log(`EzyPromo API berjalan di http://localhost:${info.port}`)
})

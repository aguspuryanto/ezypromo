/**
 * Entry point Vercel (service `api` di vercel.json).
 * Vercel meneruskan path asli (/api/...), jadi app dipasang di bawah prefix /api.
 * Untuk server Node lokal / self-hosted, gunakan src/main.ts.
 */
import { Hono } from 'hono'
import { app } from './app'

const vercelApp = new Hono().route('/api', app)
vercelApp.notFound((c) => c.json({ error: 'Not found' }, 404))

export default vercelApp

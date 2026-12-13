/**
 * Entry point Vercel (service `api` di vercel.json).
 * Vercel meneruskan path asli (/api/...), jadi app dipasang di bawah prefix /api.
 * Untuk server Node lokal / self-hosted, gunakan src/main.ts.
 */
import { Hono } from 'hono'
import { app } from './app'
import { listing } from './routes/listing'

// /p/* diteruskan ke service ini oleh rewrite di vercel.json (halaman listing publik).
const vercelApp = new Hono().route('/api', app).route('/p', listing)
vercelApp.notFound((c) => c.json({ error: 'Not found' }, 404))

export default vercelApp

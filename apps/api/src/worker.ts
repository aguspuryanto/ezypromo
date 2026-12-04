/**
 * Worker penjadwal lokal / self-hosted: memproses jadwal jatuh tempo setiap menit.
 * Di Supabase produksi, gunakan Supabase Cron (lihat supabase/cron.sql) sebagai gantinya.
 */
import { runDuePosts } from './services/publisher'

const INTERVAL_MS = 60_000
let running = false

async function tick() {
  if (running) return
  running = true
  try {
    const summary = await runDuePosts()
    if (summary.claimed) console.log(`[worker] ${new Date().toISOString()}`, summary)
  } catch (err) {
    console.error('[worker]', err)
  } finally {
    running = false
  }
}

console.log('EzyPromo worker aktif (interval 60 detik)')
void tick()
setInterval(tick, INTERVAL_MS)

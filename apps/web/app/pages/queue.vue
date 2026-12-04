<script setup lang="ts">
import {
  PLATFORM_LABEL,
  PLATFORM_LINK,
  isApiPlatform,
  POST_STATUSES,
  POST_STATUS_LABEL,
  type Campaign,
  type PostStatus,
  type ScheduledPost,
} from '@ezypromo/shared'

const { api, download } = useApi()
const toast = useToast()

const posts = ref<ScheduledPost[]>([])
const campaigns = ref<Campaign[]>([])
const campaignId = ref('')
const status = ref<PostStatus | ''>('')
const loading = ref(true)
const detail = ref<ScheduledPost | null>(null)

const filters = computed(() => ({ campaign_id: campaignId.value || undefined, status: status.value || undefined }))

async function load() {
  loading.value = true
  try {
    posts.value = await api<ScheduledPost[]>('/posts', { query: filters.value })
  } catch (e) {
    toast.error(e)
  } finally {
    loading.value = false
  }
}

async function copyCaption(p: ScheduledPost) {
  try {
    await navigator.clipboard.writeText(p.caption)
    toast.show('Caption disalin.')
  } catch {
    prompt('Salin caption berikut:', p.caption)
  }
}

function openPlatform(p: ScheduledPost) {
  window.open(PLATFORM_LINK[p.platform], '_blank', 'noopener')
}

async function setStatus(p: ScheduledPost, next: 'published' | 'cancelled' | 'scheduled', message: string) {
  try {
    await api(`/posts/${p.id}`, { method: 'PATCH', body: { status: next } })
    toast.show(message)
    await load()
  } catch (e) {
    toast.error(e)
  }
}

async function exportCsv() {
  try {
    const qs = new URLSearchParams(
      Object.entries(filters.value).filter((e): e is [string, string] => Boolean(e[1])),
    ).toString()
    await download(`/posts/export.csv${qs ? `?${qs}` : ''}`, 'ezypromo30-antrean.csv')
  } catch (e) {
    toast.error(e)
  }
}

watch(filters, load)

onMounted(async () => {
  await load()
  try {
    campaigns.value = await api<Campaign[]>('/campaigns')
  } catch (e) {
    toast.error(e)
  }
})
</script>

<template>
  <section>
    <div class="heading">
      <div>
        <h1>Antrean publikasi</h1>
        <p>Salin caption, buka platform, lalu tandai setelah berhasil tayang.</p>
      </div>
      <button class="outline" @click="exportCsv">↓ Ekspor CSV</button>
    </div>
    <div class="toolbar">
      <select v-model="campaignId" class="select" aria-label="Kampanye">
        <option value="">Semua kampanye</option>
        <option v-for="c in campaigns" :key="c.id" :value="c.id">{{ c.name }}</option>
      </select>
      <select v-model="status" class="select" aria-label="Status">
        <option value="">Semua status</option>
        <option v-for="s in POST_STATUSES" :key="s" :value="s">{{ POST_STATUS_LABEL[s] }}</option>
      </select>
    </div>
    <div class="panel">
      <table v-if="posts.length" class="table">
        <thead><tr><th>Tanggal</th><th>Platform</th><th>Materi</th><th>Status</th><th>Aksi</th></tr></thead>
        <tbody>
          <tr v-for="p in posts" :key="p.id">
            <td>{{ fmtDate(p.scheduled_at) }}<br /><small>{{ fmtTime(p.scheduled_at) }} WIB</small></td>
            <td>{{ PLATFORM_LABEL[p.platform] }}<br /><small class="muted">{{ p.campaigns?.name }}</small></td>
            <td>
              <a href="#" @click.prevent="detail = p">{{ p.caption.slice(0, 72) }}…</a>
              <div v-if="p.last_error && p.status !== 'published'" class="error-text">{{ p.last_error }}</div>
            </td>
            <td><span class="pill" :class="pillClass(p.status)">{{ POST_STATUS_LABEL[p.status] }}</span></td>
            <td>
              <div class="actions">
                <button class="outline small" @click="copyCaption(p)">Salin</button>
                <template v-if="!['published', 'cancelled', 'processing'].includes(p.status)">
                  <button class="outline small" @click="openPlatform(p)">Buka</button>
                  <button class="primary small" @click="setStatus(p, 'published', 'Ditandai selesai.')">Selesai</button>
                  <button class="outline small" @click="setStatus(p, 'cancelled', 'Jadwal dibatalkan.')">Batal</button>
                </template>
                <button
                  v-if="p.status === 'cancelled' || (isApiPlatform(p.platform) && ['failed', 'manual_required'].includes(p.status))"
                  class="outline small"
                  @click="setStatus(p, 'scheduled', 'Dijadwalkan ulang sekarang.')"
                >
                  Coba lagi
                </button>
              </div>
            </td>
          </tr>
        </tbody>
      </table>
      <div v-else class="empty">
        {{ loading ? 'Memuat…' : 'Antrean kosong. Buat jadwal 30 hari dari halaman Kampanye atau Kalender.' }}
      </div>
    </div>
    <PostDetail v-if="detail" :post="detail" @close="detail = null" @changed="detail = null; load()" />
  </section>
</template>

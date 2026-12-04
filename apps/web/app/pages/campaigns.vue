<script setup lang="ts">
import { CAMPAIGN_STATUS_LABEL, type Campaign } from '@ezypromo/shared'

type CampaignRow = Campaign & { media_assets: { count: number }[]; scheduled_posts: { count: number }[] }

const { api } = useApi()
const toast = useToast()

const campaigns = ref<CampaignRow[]>([])
const loading = ref(true)
const editing = ref<Campaign | null | undefined>(undefined) // undefined = tertutup, null = baru
const mediaFor = ref<Campaign | null>(null)
const busy = ref<string | null>(null)

async function load() {
  loading.value = true
  try {
    campaigns.value = await api<CampaignRow[]>('/campaigns')
  } catch (e) {
    toast.error(e)
  } finally {
    loading.value = false
  }
}

async function generate(c: Campaign) {
  if (!confirm(`Buat jadwal promosi 30 hari untuk "${c.name}"? Jadwal yang belum terbit akan diganti.`)) return
  busy.value = c.id
  try {
    const res = await api<{ created: number }>(`/campaigns/${c.id}/schedule`, { method: 'POST', body: {} })
    toast.show(`${res.created} jadwal dibuat. Periksa kalender dan antrean publikasi.`)
    await load()
  } catch (e) {
    toast.error(e)
  } finally {
    busy.value = null
  }
}

async function toggle(c: Campaign) {
  try {
    await api(`/campaigns/${c.id}`, { method: 'PATCH', body: { status: c.status === 'active' ? 'paused' : 'active' } })
    await load()
  } catch (e) {
    toast.error(e)
  }
}

async function remove(c: Campaign) {
  if (!confirm(`Hapus kampanye "${c.name}" beserta semua jadwal dan materinya?`)) return
  try {
    await api(`/campaigns/${c.id}`, { method: 'DELETE' })
    toast.show('Kampanye dihapus.')
    await load()
  } catch (e) {
    toast.error(e)
  }
}

async function onSaved() {
  editing.value = undefined
  await load()
}

onMounted(load)
</script>

<template>
  <section>
    <div class="heading">
      <div>
        <h1>Kampanye</h1>
        <p>Satu properti atau produk promosi dalam satu kampanye.</p>
      </div>
      <button class="primary" @click="editing = null">＋ Buat kampanye</button>
    </div>

    <div class="notice">
      Hanya kampanye berstatus <b>Aktif</b> yang diproses penjadwal. Jadwal kampanye yang dijeda menunggu sampai
      kampanye diaktifkan kembali.
    </div>

    <div class="panel">
      <table v-if="campaigns.length" class="table">
        <thead><tr><th>Nama kampanye</th><th>Harga</th><th>Materi / Jadwal</th><th>Status</th><th>Aksi</th></tr></thead>
        <tbody>
          <tr v-for="c in campaigns" :key="c.id">
            <td><b>{{ c.name }}</b><br /><small class="muted">{{ c.location }}</small></td>
            <td>{{ c.price_text }}</td>
            <td>{{ c.media_assets[0]?.count ?? 0 }} materi • {{ c.scheduled_posts[0]?.count ?? 0 }} jadwal</td>
            <td><span class="pill" :class="{ done: c.status === 'active' }">{{ CAMPAIGN_STATUS_LABEL[c.status] }}</span></td>
            <td>
              <div class="actions">
                <button class="outline small" @click="editing = c">Edit</button>
                <button class="outline small" @click="mediaFor = c">Materi</button>
                <button class="primary small" :disabled="busy === c.id" @click="generate(c)">
                  {{ busy === c.id ? 'Membuat…' : 'Jadwal 30 hari' }}
                </button>
                <button class="outline small" @click="toggle(c)">{{ c.status === 'active' ? 'Jeda' : 'Aktifkan' }}</button>
                <button class="danger small" @click="remove(c)">Hapus</button>
              </div>
            </td>
          </tr>
        </tbody>
      </table>
      <div v-else class="empty">{{ loading ? 'Memuat…' : 'Belum ada kampanye.' }}</div>
    </div>

    <CampaignForm v-if="editing !== undefined" :campaign="editing" @saved="onSaved" @close="editing = undefined" />
    <MediaManager v-if="mediaFor" :campaign="mediaFor" @close="mediaFor = null; load()" />
  </section>
</template>

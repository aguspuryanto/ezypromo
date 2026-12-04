<script setup lang="ts">
import { PLATFORM_LABEL, type Campaign, type ScheduledPost } from '@ezypromo/shared'

const { api } = useApi()
const toast = useToast()

const campaigns = ref<Campaign[]>([])
const posts = ref<ScheduledPost[]>([])
const campaignId = ref('')
const generating = ref(false)

const today = dateKey(new Date())
const monthStart = `${today.slice(0, 8)}01`
const end = addDaysKey(today, 29)

const WEEKDAYS = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab']
const monthLabel = new Intl.DateTimeFormat('id-ID', { timeZone: 'UTC', day: 'numeric', month: 'short' })

const days = computed(() => {
  const byDay = new Map<string, ScheduledPost[]>()
  for (const p of posts.value) {
    const k = dateKey(p.scheduled_at)
    byDay.set(k, [...(byDay.get(k) ?? []), p])
  }
  const list = []
  for (let k = monthStart; k <= end; k = addDaysKey(k, 1)) {
    list.push({ key: k, label: monthLabel.format(new Date(`${k}T00:00:00Z`)), items: byDay.get(k) ?? [] })
  }
  return list
})
const offset = computed(() => new Date(`${monthStart}T00:00:00Z`).getUTCDay())

async function loadPosts() {
  try {
    posts.value = await api<ScheduledPost[]>('/posts', {
      query: {
        campaign_id: campaignId.value || undefined,
        from: `${monthStart}T00:00:00+07:00`,
        to: `${end}T23:59:59+07:00`,
      },
    })
  } catch (e) {
    toast.error(e)
  }
}

async function generate() {
  const c = campaigns.value.find((x) => x.id === campaignId.value)
  if (!c) return toast.show('Pilih kampanye terlebih dahulu.', 'error')
  if (!confirm(`Buat ulang jadwal 30 hari untuk "${c.name}"? Jadwal yang belum terbit akan diganti.`)) return
  generating.value = true
  try {
    const res = await api<{ created: number }>(`/campaigns/${c.id}/schedule`, { method: 'POST', body: {} })
    toast.show(`${res.created} jadwal dibuat.`)
    await loadPosts()
  } catch (e) {
    toast.error(e)
  } finally {
    generating.value = false
  }
}

watch(campaignId, loadPosts)

onMounted(async () => {
  try {
    campaigns.value = await api<Campaign[]>('/campaigns')
    campaignId.value = campaigns.value.find((c) => c.status === 'active')?.id ?? campaigns.value[0]?.id ?? ''
    if (!campaignId.value) await loadPosts()
  } catch (e) {
    toast.error(e)
  }
})
</script>

<template>
  <section>
    <div class="heading">
      <div>
        <h1>Kalender 30 hari</h1>
        <p>Jadwal konten berdasarkan tanggal dan platform (WIB).</p>
      </div>
      <button class="outline" :disabled="generating || !campaignId" @click="generate">
        {{ generating ? 'Membuat…' : '↻ Buat ulang jadwal 30 hari' }}
      </button>
    </div>
    <div class="notice">
      Membuat ulang jadwal mengganti antrean yang belum terbit untuk kampanye terpilih. Konten yang sudah terbit tetap
      dipertahankan.
    </div>
    <div class="toolbar">
      <select v-model="campaignId" class="select" aria-label="Kampanye">
        <option value="">Semua kampanye</option>
        <option v-for="c in campaigns" :key="c.id" :value="c.id">{{ c.name }}</option>
      </select>
    </div>
    <div class="panel">
      <div class="calendar">
        <div v-for="w in WEEKDAYS" :key="w" class="label" style="padding: 5px">{{ w }}</div>
        <div v-for="i in offset" :key="`pad-${i}`" />
        <div v-for="d in days" :key="d.key" class="day" :class="{ past: d.key < today, today: d.key === today }">
          <div class="num">{{ d.label }}</div>
          <div
            v-for="p in d.items.slice(0, 3)"
            :key="p.id"
            class="event"
            :class="pillClass(p.status)"
            :title="`${PLATFORM_LABEL[p.platform]} ${fmtTime(p.scheduled_at)} — ${p.campaigns?.name ?? ''}`"
          >
            {{ fmtTime(p.scheduled_at) }} {{ PLATFORM_LABEL[p.platform] }}
          </div>
          <small v-if="d.items.length > 3">+{{ d.items.length - 3 }} lainnya</small>
        </div>
      </div>
    </div>
  </section>
</template>

<script setup lang="ts">
import {
  CAMPAIGN_STATUS_LABEL,
  PLATFORMS,
  PLATFORM_LABEL,
  POST_STATUS_LABEL,
  PERSONAL_PLATFORMS,
  isApiPlatform,
  type Campaign,
  type PlatformAccount,
  type ScheduledPost,
} from '@ezypromo/shared'

const { api } = useApi()
const toast = useToast()

const posts = ref<ScheduledPost[]>([])
const campaigns = ref<Campaign[]>([])
const accounts = ref<PlatformAccount[]>([])
const showForm = ref(false)
const loading = ref(true)

async function load() {
  loading.value = true
  try {
    const [p, c, pl] = await Promise.all([
      api<ScheduledPost[]>('/posts'),
      api<Campaign[]>('/campaigns'),
      api<{ accounts: PlatformAccount[] }>('/platforms'),
    ])
    posts.value = p
    campaigns.value = c
    accounts.value = pl.accounts
  } catch (e) {
    toast.error(e)
  } finally {
    loading.value = false
  }
}

const count = (s: ScheduledPost['status']) => posts.value.filter((p) => p.status === s).length

/** Pengingat: tugas Grup Facebook hari ini yang belum selesai, dan jumlah grup yang belum diposting. */
const groupToday = computed(() => {
  const today = dateKey(new Date())
  const tasks = posts.value.filter(
    (p) => p.platform === 'facebook_group' && dateKey(p.scheduled_at) <= today && ['scheduled', 'manual_required'].includes(p.status),
  )
  const remaining = tasks.reduce((sum, p) => {
    const shared = new Set((p.group_post_shares ?? []).map((s) => s.group_id))
    return sum + (p.target_group_ids ?? []).filter((id) => !shared.has(id)).length
  }, 0)
  const overdue = tasks.filter((p) => dateKey(p.scheduled_at) < today).length
  return { tasks: tasks.length, remaining, overdue }
})
const upcoming = computed(() =>
  posts.value.filter((p) => !['published', 'cancelled'].includes(p.status)).slice(0, 6),
)

const channels = computed(() =>
  PLATFORMS.map((p) => {
    const connected = accounts.value.filter((a) => a.platform === p && a.status === 'connected')
    const api = isApiPlatform(p)
    return {
      platform: p,
      dot: api ? (connected.length ? 'ok' : '') : 'manual',
      text: api
        ? connected.length
          ? connected.map((a) => a.account_label).join(', ')
          : 'API belum dihubungkan'
        : PERSONAL_PLATFORMS.includes(p)
          ? 'Berbantuan: Kit Bagikan'
          : 'Manual publishing',
    }
  }),
)

async function onSaved() {
  showForm.value = false
  await load()
}

onMounted(load)
</script>

<template>
  <section>
    <div class="heading">
      <div>
        <h1>Dashboard promosi</h1>
        <p>Pantau materi dan jadwal publikasi 30 hari.</p>
      </div>
      <button class="primary" @click="showForm = true">＋ Buat kampanye</button>
    </div>

    <div class="cards">
      <div class="card"><div class="label">TOTAL JADWAL</div><div class="metric">{{ posts.length }}</div><div class="muted">item publikasi</div></div>
      <div class="card"><div class="label">TERJADWAL</div><div class="metric">{{ count('scheduled') }}</div><div class="muted">menunggu waktu tayang</div></div>
      <div class="card"><div class="label">PERLU TINDAKAN</div><div class="metric">{{ count('manual_required') + count('failed') }}</div><div class="muted">manual / gagal</div></div>
      <div class="card"><div class="label">SUDAH SELESAI</div><div class="metric">{{ count('published') }}</div><div class="muted">sudah tayang</div></div>
    </div>

    <div v-if="groupToday.tasks" class="notice" style="display: flex; justify-content: space-between; align-items: center; gap: 12px">
      <span>
        <b>Tugas grup Facebook hari ini:</b> {{ groupToday.remaining }} grup belum diposting
        ({{ groupToday.tasks }} tugas{{ groupToday.overdue ? `, ${groupToday.overdue} terlewat dari hari sebelumnya` : '' }}).
      </span>
      <NuxtLink to="/queue" class="button primary small">Buka antrean</NuxtLink>
    </div>
    <div class="panel" style="margin-bottom: 16px">
      <h3>Status kanal</h3>
      <div class="platforms">
        <div v-for="ch in channels" :key="ch.platform" class="platform">
          <span class="dot" :class="ch.dot" />
          <strong>{{ PLATFORM_LABEL[ch.platform] }}</strong>
          <small class="muted">{{ ch.text }}</small>
        </div>
      </div>
    </div>

    <div class="layout">
      <div class="panel">
        <h3>Publikasi berikutnya</h3>
        <table v-if="upcoming.length" class="table">
          <thead><tr><th>Waktu</th><th>Platform</th><th>Status</th></tr></thead>
          <tbody>
            <tr v-for="p in upcoming" :key="p.id">
              <td>{{ fmtDate(p.scheduled_at) }}<br /><small>{{ fmtTime(p.scheduled_at) }} WIB</small></td>
              <td>{{ PLATFORM_LABEL[p.platform] }}<br /><small class="muted">{{ p.campaigns?.name }}</small></td>
              <td><span class="pill" :class="pillClass(p.status)">{{ POST_STATUS_LABEL[p.status] }}</span></td>
            </tr>
          </tbody>
        </table>
        <div v-else class="empty">
          {{ loading ? 'Memuat…' : 'Belum ada jadwal. Buat kampanye lalu buat jadwal 30 hari.' }}
        </div>
      </div>
      <div class="panel">
        <h3>Ringkasan kampanye</h3>
        <template v-if="campaigns.length">
          <div v-for="c in campaigns" :key="c.id" style="padding: 9px 0; border-bottom: 1px solid var(--line)">
            <b>{{ c.name }}</b>
            <div class="muted">
              {{ posts.filter((p) => p.campaign_id === c.id).length }} jadwal • {{ CAMPAIGN_STATUS_LABEL[c.status] }}
            </div>
          </div>
        </template>
        <div v-else class="empty">{{ loading ? 'Memuat…' : 'Belum ada kampanye.' }}</div>
      </div>
    </div>

    <CampaignForm v-if="showForm" @saved="onSaved" @close="showForm = false" />
  </section>
</template>

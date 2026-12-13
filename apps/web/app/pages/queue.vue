<script setup lang="ts">
import {
  PLATFORM_LABEL,
  PLATFORM_LINK,
  isApiPlatform,
  isSocialPlatform,
  POST_STATUSES,
  POST_STATUS_LABEL,
  type Campaign,
  type FacebookGroup,
  type PlatformAccount,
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
const publishingId = ref<string | null>(null)
const connectedPlatforms = ref<Set<string>>(new Set())
const detail = ref<ScheduledPost | null>(null)
const groups = ref<FacebookGroup[]>([])
const groupPost = ref<ScheduledPost | null>(null)
const sharePost = ref<ScheduledPost | null>(null)

const activeGroups = computed(() => groups.value.filter((g) => g.active))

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

/** Tugas Grup Facebook; jadwal Facebook Page lama hanya jika sudah punya catatan grup (riwayat). */
function canShareToGroups(p: ScheduledPost) {
  if (['cancelled', 'processing'].includes(p.status)) return false
  return p.platform === 'facebook_group' || (p.platform === 'facebook' && Boolean(p.group_post_shares?.length))
}
/** Grup sasaran yang masih aktif: hasil rotasi untuk tugas grup, atau semua grup aktif untuk jadwal lama. */
function groupTargets(p: ScheduledPost) {
  if (p.platform !== 'facebook_group' || !p.target_group_ids) return activeGroups.value
  const ids = new Set(p.target_group_ids)
  return activeGroups.value.filter((g) => ids.has(g.id))
}
/** Jumlah grup sasaran yang sudah dibagikan untuk posting ini. */
function groupsDone(p: ScheduledPost) {
  const shared = new Set((p.group_post_shares ?? []).map((s) => s.group_id))
  return groupTargets(p).filter((g) => shared.has(g.id)).length
}
function canAutoPost(p: ScheduledPost) {
  return isApiPlatform(p.platform) && connectedPlatforms.value.has(p.platform)
}

async function publishNow(p: ScheduledPost) {
  publishingId.value = p.id
  try {
    const { result } = await api<{ result: 'published' | 'manual' | 'retry' | 'failed' }>(`/posts/${p.id}/publish`, {
      method: 'POST',
    })
    if (result === 'published') {
      toast.show(`Berhasil diposting ke ${PLATFORM_LABEL[p.platform]}.`)
    } else {
      toast.show('Posting belum berhasil; cek pesan error di antrean.')
    }
    await load()
  } catch (e) {
    toast.error(e)
  } finally {
    publishingId.value = null
  }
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
    const [campList, platRes, groupList] = await Promise.all([
      api<Campaign[]>('/campaigns'),
      api<{ accounts: PlatformAccount[] }>('/platforms'),
      api<FacebookGroup[]>('/groups'),
    ])
    campaigns.value = campList
    groups.value = groupList
    connectedPlatforms.value = new Set(
      platRes.accounts.filter((a) => a.status === 'connected' && a.external_account_id).map((a) => a.platform),
    )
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
        <p>Salin caption, buka platform, lalu tandai setelah berhasil tayang. Untuk profil Facebook dan Instagram pribadi, pakai <b>Bagikan</b> (dari HP: foto + caption langsung ke aplikasi). Tugas <b>Grup Facebook</b> berisi grup hasil rotasi harian; buka lewat tombol <b>Grup FB</b>.</p>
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
              <small v-if="canShareToGroups(p) || p.platform === 'facebook_group'" class="muted">
                Grup: {{ groupsDone(p) }}/{{ groupTargets(p).length }}
                <template v-if="p.platform === 'facebook_group'">— {{ groupTargets(p).map((g) => g.name).join(', ') }}</template>
              </small>
            </td>
            <td><span class="pill" :class="pillClass(p.status)">{{ POST_STATUS_LABEL[p.status] }}</span></td>
            <td>
              <div class="actions">
                <button class="outline small" @click="copyCaption(p)">Salin</button>
                <button
                  v-if="canShareToGroups(p)"
                  :class="p.platform === 'facebook_group' ? 'primary small' : 'outline small'"
                  title="Posting berbantuan ke grup Facebook"
                  @click="groupPost = p"
                >
                  Grup FB {{ groupsDone(p) }}/{{ groupTargets(p).length }}
                </button>
                <template v-if="!['published', 'cancelled', 'processing'].includes(p.status)">
                  <button
                    v-if="canAutoPost(p)"
                    class="primary small"
                    :disabled="publishingId === p.id"
                    @click="publishNow(p)"
                  >
                    {{ publishingId === p.id ? 'Memposting…' : `Post ${PLATFORM_LABEL[p.platform]}` }}
                  </button>
                  <button
                    v-if="isSocialPlatform(p.platform)"
                    :class="canAutoPost(p) ? 'outline small' : 'primary small'"
                    @click="sharePost = p"
                  >
                    Bagikan
                  </button>
                  <button v-else-if="p.platform !== 'facebook_group'" class="outline small" @click="openPlatform(p)">Buka</button>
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
    <ShareKitModal v-if="sharePost" :post="sharePost" @close="sharePost = null" @changed="sharePost = null; load()" />
    <GroupShareModal
      v-if="groupPost"
      :post="groupPost"
      :groups="groups"
      @close="groupPost = null"
      @changed="groupPost = null; load()"
    />
  </section>
</template>

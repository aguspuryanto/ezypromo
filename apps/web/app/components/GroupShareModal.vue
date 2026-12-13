<script setup lang="ts">
import {
  GROUP_POST_GAP_SECONDS,
  buildCaption,
  groupCaptionDay,
  type Campaign,
  type FacebookGroup,
  type GroupPostShare,
  type MediaAsset,
  type PostStatus,
  type ScheduledPost,
} from '@ezypromo/shared'

/**
 * Posting berbantuan ke grup Facebook: salin caption (variasi per grup), buka grup, tandai sudah diposting.
 * Tugas 'facebook_group' hanya menampilkan grup sasaran hasil rotasi; jadwal Facebook Page lama menampilkan
 * semua grup aktif. Tidak ada login/otomasi ke Facebook.
 */
const props = defineProps<{ post: ScheduledPost; groups: FacebookGroup[] }>()
const emit = defineEmits<{ close: []; changed: [] }>()
const { api } = useApi()
const toast = useToast()

const shares = ref<GroupPostShare[]>([...(props.post.group_post_shares ?? [])])
const busyId = ref<string | null>(null)
const dirty = ref(false)

const campaign = ref<(Campaign & { media: MediaAsset[] }) | null>(null)
const varyCaption = ref(true)
const includeLink = ref(true)

/** Grup yang ditampilkan: sasaran tugas ini (urutan rotasi), atau semua grup aktif untuk jadwal lama. */
const targetGroups = computed(() => {
  const active = props.groups.filter((g) => g.active)
  const ids = props.post.target_group_ids
  if (props.post.platform !== 'facebook_group' || !ids) return active
  const byId = new Map(active.map((g) => [g.id, g]))
  return ids.map((id) => byId.get(id)).filter((g): g is FacebookGroup => Boolean(g))
})

/** Hitung mundur jeda antar grup agar posting tidak beruntun (bisa dilewati). */
const gapLeft = ref(0)
let timer: ReturnType<typeof setInterval> | undefined
function startGap() {
  gapLeft.value = GROUP_POST_GAP_SECONDS
  clearInterval(timer)
  timer = setInterval(() => {
    gapLeft.value = Math.max(0, gapLeft.value - 1)
    if (!gapLeft.value) clearInterval(timer)
  }, 1000)
}
function skipGap() {
  gapLeft.value = 0
  clearInterval(timer)
}
onBeforeUnmount(() => clearInterval(timer))

const sharedAt = computed(() => new Map(shares.value.map((s) => [s.group_id, s.posted_at])))
const doneCount = computed(() => targetGroups.value.filter((g) => sharedAt.value.has(g.id)).length)
const nextGroup = computed(() => targetGroups.value.find((g) => !sharedAt.value.has(g.id)) ?? null)
const listingUrl = computed(() => campaign.value?.listing_page_url ?? null)
const photos = computed(() => (campaign.value?.media ?? []).filter((m) => m.media_type === 'image').slice(0, 10))

onMounted(async () => {
  try {
    campaign.value = await api<Campaign & { media: MediaAsset[] }>(`/campaigns/${props.post.campaign_id}`)
  } catch (e) {
    toast.error(e)
  }
})

/**
 * Caption untuk satu grup. Variasi: judul & kalimat pembuka berbeda tiap grup (dari data kampanye), agar
 * teks tidak identik di banyak grup. Tanpa variasi: caption jadwal apa adanya (termasuk suntingan manual).
 */
function captionFor(g: FacebookGroup): string {
  const index = Math.max(0, targetGroups.value.indexOf(g))
  const base =
    varyCaption.value && campaign.value
      ? buildCaption(campaign.value, groupCaptionDay(props.post.scheduled_at, index), 'facebook_group')
      : props.post.caption
  return includeLink.value && listingUrl.value ? `${base}\n\nFoto & detail lengkap: ${listingUrl.value}` : base
}

async function copyAndOpen(g: FacebookGroup) {
  const text = captionFor(g)
  try {
    await navigator.clipboard.writeText(text)
    toast.show(`Caption disalin. Tempel di grup "${g.name}".`)
  } catch {
    prompt('Salin caption berikut:', text)
  }
  window.open(g.url, '_blank', 'noopener')
}

async function mark(g: FacebookGroup, done: boolean) {
  busyId.value = g.id
  try {
    const res = await api<{ shares: GroupPostShare[]; status: PostStatus }>(
      `/posts/${props.post.id}/groups/${g.id}`,
      { method: done ? 'PUT' : 'DELETE' },
    )
    shares.value = res.shares
    dirty.value = true
    if (done) {
      if (res.status === 'published' && props.post.status !== 'published') {
        toast.show('Semua grup sudah diposting. Tugas ditandai selesai.')
      } else if (doneCount.value < targetGroups.value.length) {
        startGap()
      }
    }
  } catch (e) {
    toast.error(e)
  } finally {
    busyId.value = null
  }
}

function downloadUrl(url: string, i: number) {
  return `${url}${url.includes('?') ? '&' : '?'}download=foto-${i + 1}.jpg`
}

function close() {
  if (dirty.value) emit('changed')
  else emit('close')
}
</script>

<template>
  <AppModal :title="`Posting ke grup Facebook — ${doneCount}/${targetGroups.length}`" @close="close">
    <p class="muted" style="margin-top: 0">
      {{ post.campaigns?.name }} · {{ fmtDate(post.scheduled_at) }} {{ fmtTime(post.scheduled_at) }} WIB.
      Untuk tiap grup: klik <b>Salin &amp; buka</b>, tempel caption{{ photos.length ? ' dan unggah foto' : '' }} di grup,
      kirim, lalu klik <b>Sudah diposting</b>.
    </p>

    <div class="checks" style="margin-bottom: 10px">
      <label title="Judul dan kalimat pembuka berbeda di tiap grup agar tidak terlihat seperti spam">
        <input v-model="varyCaption" type="checkbox" :disabled="!campaign" /> Variasi caption per grup
      </label>
      <label v-if="listingUrl"><input v-model="includeLink" type="checkbox" /> Sertakan link listing</label>
    </div>
    <small v-if="varyCaption" class="muted">
      Variasi dibuat dari data kampanye; suntingan manual pada caption jadwal ini tidak ikut. Matikan untuk memakai caption
      jadwal apa adanya.
    </small>

    <div v-if="photos.length" class="share-step">
      <h4>Foto ({{ photos.length }}) — ketuk untuk mengunduh</h4>
      <div class="share-photos">
        <a v-for="(m, i) in photos" :key="m.id" :href="downloadUrl(m.public_url, i)" :title="`Unduh foto ${i + 1}`">
          <img :src="m.public_url" :alt="m.alt_text ?? `Foto ${i + 1}`" loading="lazy" />
          <span>↓ {{ i + 1 }}</span>
        </a>
      </div>
    </div>

    <details v-if="nextGroup" class="share-step">
      <summary><b>Lihat caption untuk "{{ nextGroup.name }}"</b></summary>
      <div class="caption-preview" style="margin-top: 8px">{{ captionFor(nextGroup) }}</div>
    </details>

    <div v-if="gapLeft" class="notice" style="margin-top: 12px">
      Jeda sebelum grup berikutnya: <b>{{ gapLeft }} detik</b>. Memberi jeda membantu agar posting tidak terlihat
      seperti spam. <button class="linkbtn" @click="skipGap">Lewati jeda</button>
    </div>

    <div v-if="!targetGroups.length" class="empty">
      <template v-if="post.platform === 'facebook_group' && post.target_group_ids?.length">
        Grup sasaran tugas ini sudah dihapus atau dinonaktifkan.
      </template>
      <template v-else>
        Belum ada grup aktif. Tambahkan grup di <NuxtLink to="/settings" class="linkbtn">Integrasi Platform</NuxtLink>.
      </template>
    </div>
    <table v-else class="table" style="margin-top: 12px">
      <tbody>
        <tr v-for="g in targetGroups" :key="g.id">
          <td>
            <b>{{ g.name }}</b>
            <span v-for="t in g.tags" :key="t" class="pill" style="margin-left: 4px">{{ t }}</span><br />
            <small v-if="sharedAt.has(g.id)" class="muted">
              Diposting {{ fmtDate(sharedAt.get(g.id)!) }} {{ fmtTime(sharedAt.get(g.id)!) }} WIB
            </small>
            <small v-else class="muted">Belum diposting</small>
          </td>
          <td>
            <div class="actions" style="justify-content: flex-end">
              <template v-if="sharedAt.has(g.id)">
                <span class="pill done">✓ Sudah</span>
                <button class="outline small" :disabled="busyId === g.id" @click="mark(g, false)">Batalkan tanda</button>
              </template>
              <template v-else>
                <button class="outline small" :disabled="gapLeft > 0" @click="copyAndOpen(g)">Salin &amp; buka</button>
                <button class="primary small" :disabled="busyId === g.id" @click="mark(g, true)">Sudah diposting</button>
              </template>
            </div>
          </td>
        </tr>
      </tbody>
    </table>
  </AppModal>
</template>

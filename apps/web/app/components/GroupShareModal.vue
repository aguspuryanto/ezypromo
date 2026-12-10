<script setup lang="ts">
import {
  GROUP_POST_GAP_SECONDS,
  type FacebookGroup,
  type GroupPostShare,
  type PostStatus,
  type ScheduledPost,
} from '@ezypromo/shared'

const props = defineProps<{ post: ScheduledPost; groups: FacebookGroup[] }>()
const emit = defineEmits<{ close: []; changed: [] }>()
const { api } = useApi()
const toast = useToast()

const shares = ref<GroupPostShare[]>([...(props.post.group_post_shares ?? [])])
const busyId = ref<string | null>(null)
const dirty = ref(false)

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
const doneCount = computed(() => props.groups.filter((g) => sharedAt.value.has(g.id)).length)

async function copyAndOpen(g: FacebookGroup) {
  try {
    await navigator.clipboard.writeText(props.post.caption)
    toast.show(`Caption disalin. Tempel di grup "${g.name}".`)
  } catch {
    prompt('Salin caption berikut:', props.post.caption)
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
        toast.show('Semua grup sudah diposting. Jadwal ditandai selesai.')
      } else if (doneCount.value < props.groups.length) {
        startGap()
      }
    }
  } catch (e) {
    toast.error(e)
  } finally {
    busyId.value = null
  }
}

function close() {
  if (dirty.value) emit('changed')
  else emit('close')
}
</script>

<template>
  <AppModal :title="`Posting ke grup Facebook — ${doneCount}/${groups.length}`" @close="close">
    <p class="muted" style="margin-top: 0">
      {{ post.campaigns?.name }} · {{ fmtDate(post.scheduled_at) }} {{ fmtTime(post.scheduled_at) }} WIB.
      Untuk tiap grup: klik <b>Salin &amp; buka</b>, tempel caption{{ post.media_assets?.public_url ? ' dan unggah gambar' : '' }}
      di grup, kirim, lalu klik <b>Sudah diposting</b>.
    </p>

    <div v-if="post.media_assets?.public_url" class="actions" style="margin-bottom: 12px; align-items: center">
      <img :src="post.media_assets.public_url" alt="" style="height: 64px; border-radius: 8px" />
      <a class="outline small" style="display: inline-block" :href="post.media_assets.public_url" target="_blank" rel="noopener">
        Buka gambar untuk diunduh
      </a>
    </div>

    <div v-if="gapLeft" class="notice">
      Jeda sebelum grup berikutnya: <b>{{ gapLeft }} detik</b>. Memberi jeda membantu agar posting tidak terlihat
      seperti spam. <button class="linkbtn" @click="skipGap">Lewati jeda</button>
    </div>

    <div v-if="!groups.length" class="empty">
      Belum ada grup aktif. Tambahkan grup di <NuxtLink to="/settings" class="linkbtn">Integrasi Platform</NuxtLink>.
    </div>
    <table v-else class="table">
      <tbody>
        <tr v-for="g in groups" :key="g.id">
          <td>
            <b>{{ g.name }}</b><br />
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

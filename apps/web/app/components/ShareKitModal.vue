<script setup lang="ts">
import { PLATFORM_LABEL, PLATFORM_LINK, isInstagramPlatform, type Campaign, type MediaAsset, type ScheduledPost } from '@ezypromo/shared'

/**
 * Kit Bagikan: posting berbantuan untuk kanal tanpa API (profil Facebook, Instagram pribadi) atau saat
 * akun belum terhubung. Di HP, foto + caption dikirim ke share sheet bawaan (Web Share API); di desktop,
 * pengguna mengunduh foto, menyalin caption, dan membuka platform. Tidak ada login/otomasi ke Meta.
 */
const props = defineProps<{ post: ScheduledPost }>()
const emit = defineEmits<{ close: []; changed: [] }>()
const { api } = useApi()
const toast = useToast()
const { setListingPage, copyText, facebookShareUrl } = useListingPage()

const MAX_FILES = 10
const isInstagram = isInstagramPlatform(props.post.platform)
const label = PLATFORM_LABEL[props.post.platform]

const campaign = ref<(Campaign & { media: MediaAsset[] }) | null>(null)
const files = ref<File[]>([])
const preparing = ref(true)
const listingUrl = ref<string | null>(null)
const busy = ref(false)

/** Foto jadwal ini lebih dulu, lalu foto kampanye lainnya (maks. 10, batas carousel Instagram). */
const photos = computed(() => {
  const images = (campaign.value?.media ?? []).filter((m) => m.media_type === 'image')
  const first = props.post.media_assets?.public_url
  return [...images].sort((a, b) => Number(b.public_url === first) - Number(a.public_url === first)).slice(0, MAX_FILES)
})

const canShareFiles = computed(
  () => files.value.length > 0 && typeof navigator.canShare === 'function' && navigator.canShare({ files: files.value }),
)

const tip = computed(() => {
  switch (props.post.platform) {
    case 'facebook_personal':
      return 'Pilih Facebook, lalu pastikan tujuan posting adalah profil Anda (Feed, bukan Story).'
    case 'facebook':
      return 'Di aplikasi Facebook, beralih ke Page Anda sebelum memposting.'
    default:
      return 'Pilih Instagram, lalu Feed/Postingan. Tempel caption di kolom keterangan.'
  }
})

const ext = (type: string) => (type.includes('png') ? 'png' : type.includes('webp') ? 'webp' : 'jpg')

/** Unduh foto sebagai File lebih dulu: share() harus dipanggil langsung dari klik, tanpa menunggu fetch. */
async function prepareFiles() {
  const result: File[] = []
  for (const [i, m] of photos.value.entries()) {
    try {
      const blob = await (await fetch(m.public_url)).blob()
      result.push(new File([blob], `foto-${i + 1}.${ext(blob.type)}`, { type: blob.type || 'image/jpeg' }))
    } catch {
      // Foto yang gagal diambil (mis. jaringan/CORS) dilewati; masih bisa diunduh manual.
    }
  }
  files.value = result
}

onMounted(async () => {
  try {
    campaign.value = await api<Campaign & { media: MediaAsset[] }>(`/campaigns/${props.post.campaign_id}`)
    listingUrl.value = campaign.value.listing_page_url ?? null
    await prepareFiles()
  } catch (e) {
    toast.error(e)
  } finally {
    preparing.value = false
  }
})

async function shareNative() {
  // Salin caption dulu: Facebook/Instagram mengabaikan teks dari share sheet, jadi caption ditempel manual.
  navigator.clipboard?.writeText(props.post.caption).catch(() => {})
  try {
    await navigator.share({ files: files.value, title: campaign.value?.property_title, text: props.post.caption })
    toast.show('Caption sudah disalin. Tempel di kolom keterangan sebelum memposting.')
  } catch (e) {
    if ((e as Error).name !== 'AbortError') toast.error(e)
  }
}

function downloadUrl(url: string, i: number) {
  // Supabase Storage: ?download memaksa unduh (bukan membuka tab) dengan nama file ini.
  return `${url}${url.includes('?') ? '&' : '?'}download=foto-${i + 1}.jpg`
}

async function enableListing() {
  busy.value = true
  try {
    listingUrl.value = await setListingPage(props.post.campaign_id, true)
    toast.show('Halaman listing aktif.')
  } catch (e) {
    toast.error(e)
  } finally {
    busy.value = false
  }
}

async function markDone() {
  busy.value = true
  try {
    await api(`/posts/${props.post.id}`, { method: 'PATCH', body: { status: 'published' } })
    toast.show('Ditandai sudah diposting.')
    emit('changed')
  } catch (e) {
    toast.error(e)
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <AppModal :title="`Kit Bagikan — ${label}`" @close="emit('close')">
    <p class="muted" style="margin-top: 0">
      {{ campaign?.name ?? 'Memuat…' }} • {{ fmtDate(post.scheduled_at) }} {{ fmtTime(post.scheduled_at) }} WIB
    </p>

    <div class="share-step">
      <h4>1. Bagikan foto + caption</h4>
      <template v-if="preparing">
        <p class="muted">Menyiapkan foto…</p>
      </template>
      <template v-else-if="canShareFiles">
        <button class="primary" style="width: 100%" @click="shareNative">
          Bagikan {{ files.length }} foto ke aplikasi {{ isInstagram ? 'Instagram' : 'Facebook' }}
        </button>
        <small class="muted">Caption otomatis disalin. {{ tip }}</small>
      </template>
      <template v-else>
        <p class="muted" style="margin: 0 0 8px">
          Berbagi langsung ke aplikasi hanya tersedia di HP. Di komputer: unduh foto, salin caption, lalu buka
          {{ isInstagram ? 'Instagram' : 'Facebook' }} dan buat postingan baru.
        </p>
        <div class="actions">
          <button class="primary small" @click="copyText(post.caption, 'Caption disalin.')">Salin caption</button>
          <a class="button outline small" :href="PLATFORM_LINK[post.platform]" target="_blank" rel="noopener">
            Buka {{ isInstagram ? 'Instagram' : 'Facebook' }}
          </a>
        </div>
      </template>
    </div>

    <div v-if="photos.length" class="share-step">
      <h4>Foto ({{ photos.length }})</h4>
      <div class="share-photos">
        <a v-for="(m, i) in photos" :key="m.id" :href="downloadUrl(m.public_url, i)" :title="`Unduh foto ${i + 1}`">
          <img :src="m.public_url" :alt="m.alt_text ?? `Foto ${i + 1}`" loading="lazy" />
          <span>↓ {{ i + 1 }}</span>
        </a>
      </div>
      <small class="muted">Ketuk foto untuk mengunduh.</small>
    </div>
    <p v-else-if="!preparing" class="notice" style="margin: 12px 0 0">
      Kampanye ini belum punya foto. {{ isInstagram ? 'Instagram wajib memakai foto. ' : '' }}Tambahkan lewat tombol
      <b>Materi</b> di halaman Kampanye.
    </p>

    <div class="share-step">
      <h4>Caption</h4>
      <div class="caption-preview">{{ post.caption }}</div>
      <div class="actions" style="margin-top: 8px">
        <button class="outline small" @click="copyText(post.caption, 'Caption disalin.')">Salin caption</button>
      </div>
    </div>

    <div class="share-step">
      <h4>Link listing</h4>
      <template v-if="listingUrl">
        <p class="muted" style="margin: 0 0 8px">
          Tempel di caption atau komentar pertama.{{ isInstagram ? ' Link di caption Instagram tidak bisa diklik; taruh di bio.' : '' }}
        </p>
        <div class="actions">
          <button class="outline small" @click="copyText(listingUrl, 'Link listing disalin.')">Salin link</button>
          <a v-if="!isInstagram" class="button outline small" :href="facebookShareUrl(listingUrl)" target="_blank" rel="noopener">
            Bagikan link ke Facebook
          </a>
        </div>
      </template>
      <template v-else>
        <p class="muted" style="margin: 0 0 8px">
          Aktifkan halaman listing publik (foto, spesifikasi, tombol WhatsApp) untuk dibagikan sebagai link.
        </p>
        <button class="outline small" :disabled="busy" @click="enableListing">Aktifkan halaman listing</button>
      </template>
    </div>

    <div class="actions" style="margin-top: 18px; justify-content: flex-end">
      <button class="outline" @click="emit('close')">Tutup</button>
      <button v-if="post.status !== 'published'" class="primary" :disabled="busy" @click="markDone">Sudah diposting</button>
    </div>
  </AppModal>
</template>

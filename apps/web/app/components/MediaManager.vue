<script setup lang="ts">
import type { Campaign, MediaAsset } from '@ezypromo/shared'

const props = defineProps<{ campaign: Campaign }>()
const emit = defineEmits<{ close: [] }>()
const { api } = useApi()
const { $supabase } = useNuxtApp()
const toast = useToast()

const media = ref<MediaAsset[]>([])
const uploading = ref(false)

async function load() {
  try {
    const data = await api<Campaign & { media: MediaAsset[] }>(`/campaigns/${props.campaign.id}`)
    media.value = data.media
  } catch (e) {
    toast.error(e)
  }
}

async function upload(event: Event) {
  const input = event.target as HTMLInputElement
  const files = Array.from(input.files ?? [])
  if (!files.length) return
  uploading.value = true
  try {
    for (const file of files) {
      const signed = await api<{ bucket: string; path: string; token: string }>(
        `/campaigns/${props.campaign.id}/media/upload-url`,
        { method: 'POST', body: { contentType: file.type } },
      )
      const { error } = await $supabase.storage
        .from(signed.bucket)
        .uploadToSignedUrl(signed.path, signed.token, file, { contentType: file.type })
      if (error) throw error
      await api(`/campaigns/${props.campaign.id}/media`, {
        method: 'POST',
        body: { storage_path: signed.path, alt_text: file.name },
      })
    }
    toast.show(`${files.length} materi diunggah.`)
    await load()
  } catch (e) {
    toast.error(e)
  } finally {
    uploading.value = false
    input.value = ''
  }
}

async function remove(asset: MediaAsset) {
  if (!confirm('Hapus materi ini?')) return
  try {
    await api(`/media/${asset.id}`, { method: 'DELETE' })
    media.value = media.value.filter((m) => m.id !== asset.id)
  } catch (e) {
    toast.error(e)
  }
}

onMounted(load)
</script>

<template>
  <AppModal :title="`Materi — ${campaign.name}`" @close="emit('close')">
    <div class="notice">
      Gambar dipakai bergiliran saat jadwal dibuat. Instagram wajib memakai gambar (JPG/PNG). Buat ulang jadwal setelah
      menambah materi.
    </div>
    <label class="outline" style="display: inline-block; padding: 10px 14px; border-radius: 10px; cursor: pointer">
      {{ uploading ? 'Mengunggah…' : '＋ Unggah gambar/video' }}
      <input
        type="file"
        accept="image/jpeg,image/png,image/webp,video/mp4"
        multiple
        hidden
        :disabled="uploading"
        @change="upload"
      />
    </label>
    <div v-if="media.length" class="media-grid">
      <div v-for="m in media" :key="m.id" class="media-item">
        <img v-if="m.media_type === 'image'" :src="m.public_url" :alt="m.alt_text ?? ''" />
        <video v-else :src="m.public_url" muted />
        <button class="danger small" @click="remove(m)">✕</button>
      </div>
    </div>
    <div v-else class="empty">Belum ada materi.</div>
  </AppModal>
</template>

<script setup lang="ts">
import type { Campaign } from '@ezypromo/shared'

const props = defineProps<{ campaign: Campaign }>()
const emit = defineEmits<{ close: []; changed: [] }>()
const toast = useToast()
const { setListingPage, copyText, facebookShareUrl } = useListingPage()

const url = ref(props.campaign.listing_page_url ?? null)
const busy = ref(false)
const dirty = ref(false)

async function setEnabled(enabled: boolean) {
  if (!enabled && !confirm('Nonaktifkan halaman listing? Link yang sudah dibagikan akan menampilkan "Listing tidak tersedia".')) return
  busy.value = true
  try {
    url.value = await setListingPage(props.campaign.id, enabled)
    dirty.value = true
    toast.show(enabled ? 'Halaman listing aktif.' : 'Halaman listing dinonaktifkan.')
  } catch (e) {
    toast.error(e)
  } finally {
    busy.value = false
  }
}

function close() {
  if (dirty.value) emit('changed')
  else emit('close')
}
</script>

<template>
  <AppModal :title="`Halaman listing — ${campaign.name}`" @close="close">
    <p class="muted" style="margin-top: 0">
      Halaman publik berisi foto, spesifikasi, harga, dan tombol WhatsApp. Saat link-nya dibagikan ke profil Facebook,
      grup, atau WhatsApp, yang tampil adalah kartu bergambar dengan judul dan harga.
    </p>

    <template v-if="url">
      <div class="field">
        <label for="listing-url">Link listing</label>
        <input id="listing-url" :value="url" readonly @focus="($event.target as HTMLInputElement).select()" />
      </div>
      <div class="actions" style="margin-top: 12px">
        <button class="primary small" @click="copyText(url, 'Link listing disalin.')">Salin link</button>
        <a class="button outline small" :href="url" target="_blank" rel="noopener">Buka halaman</a>
        <a class="button outline small" :href="facebookShareUrl(url)" target="_blank" rel="noopener">Bagikan ke Facebook</a>
        <button class="danger small" :disabled="busy" @click="setEnabled(false)">Nonaktifkan</button>
      </div>
      <p class="muted" style="font-size: 12px">
        Preview kartu di Facebook hanya muncul jika aplikasi diakses dari domain publik (bukan localhost).
      </p>
    </template>

    <div v-else class="actions">
      <button class="primary" :disabled="busy" @click="setEnabled(true)">
        {{ busy ? 'Mengaktifkan…' : 'Aktifkan halaman listing' }}
      </button>
    </div>
  </AppModal>
</template>

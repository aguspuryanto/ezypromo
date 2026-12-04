<script setup lang="ts">
import { CAMPAIGN_STATUSES, CAMPAIGN_STATUS_LABEL, type Campaign } from '@ezypromo/shared'

const props = defineProps<{ campaign?: Campaign | null }>()
const emit = defineEmits<{ saved: [Campaign]; close: [] }>()
const { api } = useApi()
const toast = useToast()

const form = reactive({
  name: props.campaign?.name ?? '',
  property_title: props.campaign?.property_title ?? '',
  location: props.campaign?.location ?? '',
  price_text: props.campaign?.price_text ?? '',
  contact_text: props.campaign?.contact_text ?? '',
  description: props.campaign?.description ?? '',
  highlights: props.campaign?.highlights ?? '',
  hashtags: props.campaign?.hashtags ?? '',
  status: props.campaign?.status ?? 'active',
})
const saving = ref(false)

async function submit() {
  saving.value = true
  try {
    const saved = props.campaign
      ? await api<Campaign>(`/campaigns/${props.campaign.id}`, { method: 'PATCH', body: form })
      : await api<Campaign>('/campaigns', { method: 'POST', body: form })
    toast.show('Kampanye disimpan.')
    emit('saved', saved)
  } catch (e) {
    toast.error(e)
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <AppModal :title="campaign ? 'Edit kampanye' : 'Buat kampanye'" @close="emit('close')">
    <form class="formgrid" @submit.prevent="submit">
      <div class="field full">
        <label for="f-name">Nama kampanye</label>
        <input id="f-name" v-model="form.name" required placeholder="Contoh: Tanah 15.000 m² Menganti" />
      </div>
      <div class="field">
        <label for="f-title">Nama/jenis properti</label>
        <input id="f-title" v-model="form.property_title" required placeholder="Tanah 15.000 m² SHM + 2 unit rumah" />
      </div>
      <div class="field">
        <label for="f-loc">Lokasi</label>
        <input id="f-loc" v-model="form.location" required placeholder="Menganti, Gresik, Jawa Timur" />
      </div>
      <div class="field">
        <label for="f-price">Harga penawaran</label>
        <input id="f-price" v-model="form.price_text" placeholder="Rp2.300.000.000" />
      </div>
      <div class="field">
        <label for="f-contact">Kontak</label>
        <input id="f-contact" v-model="form.contact_text" placeholder="Nama • 08xx" />
      </div>
      <div class="field full">
        <label for="f-desc">Deskripsi promosi</label>
        <textarea id="f-desc" v-model="form.description" />
      </div>
      <div class="field full">
        <label for="f-hl">Poin unggulan</label>
        <textarea id="f-hl" v-model="form.highlights" placeholder="Luas tanah 15.000 m² • Sertifikat SHM&#10;Termasuk 2 unit rumah 7×10" />
        <small>Satu poin per baris. Ditampilkan sebagai daftar di caption.</small>
      </div>
      <div class="field">
        <label for="f-tags">Hashtag</label>
        <input id="f-tags" v-model="form.hashtags" placeholder="#PropertiGresik #TanahDijual" />
      </div>
      <div class="field">
        <label for="f-status">Status</label>
        <select id="f-status" v-model="form.status">
          <option v-for="s in CAMPAIGN_STATUSES" :key="s" :value="s">{{ CAMPAIGN_STATUS_LABEL[s] }}</option>
        </select>
      </div>
      <div class="field full">
        <button class="primary" type="submit" :disabled="saving">{{ saving ? 'Menyimpan…' : 'Simpan kampanye' }}</button>
      </div>
    </form>
  </AppModal>
</template>

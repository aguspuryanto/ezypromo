<script setup lang="ts">
import {
  CAMPAIGN_STATUSES,
  CAMPAIGN_STATUS_LABEL,
  CERTIFICATES,
  CERTIFICATE_LABEL,
  PLATFORM_LABEL,
  PROPERTY_TYPES,
  PROPERTY_TYPE_LABEL,
  buildCaption,
  groupMatchesTags,
  normalizeTags,
  formatRupiah,
  parseNumber,
  priceInWords,
  pricePerM2,
  type Campaign,
  type CaptionCampaign,
  type Certificate,
  type FacebookGroup,
  type Platform,
  type PropertyType,
} from '@ezypromo/shared'

const props = defineProps<{ campaign?: Campaign | null }>()
const emit = defineEmits<{ saved: [Campaign]; close: [] }>()
const { api } = useApi()
const toast = useToast()

const c = props.campaign
const form = reactive({
  name: c?.name ?? '',
  status: c?.status ?? 'active',
  property_type: (c?.property_type ?? 'tanah') as PropertyType,
  property_title: c?.property_title ?? '',
  location: c?.location ?? '',
  land_area: c?.land_area_m2 != null ? String(c.land_area_m2) : '',
  building_area: c?.building_area_m2 != null ? String(c.building_area_m2) : '',
  certificate: (c?.certificate ?? 'SHM') as Certificate | '',
  price: c?.price_idr != null ? String(c.price_idr) : '',
  description: c?.description ?? '',
  highlights: c?.highlights ?? '',
  potentials: c?.potentials ?? '',
  closing_text: c?.closing_text ?? '',
  contact_name: c?.contact_name ?? '',
  contact_phone: c?.contact_phone ?? c?.contact_text ?? '',
  listing_label: c?.listing_label ?? '',
  listing_url: c?.listing_url ?? '',
  hashtags: c?.hashtags ?? '',
  group_tags: [...(c?.group_tags ?? [])] as string[],
})

/** Grup Facebook pengguna, untuk memilih label sasaran kampanye. */
const groups = ref<FacebookGroup[]>([])
const groupTagOptions = computed(() =>
  normalizeTags([...groups.value.flatMap((g) => g.tags ?? []), ...form.group_tags]).sort((a, b) => a.localeCompare(b)),
)
const matchingGroups = computed(
  () => groups.value.filter((g) => g.active && groupMatchesTags(g.tags ?? [], form.group_tags)).length,
)
onMounted(async () => {
  try {
    groups.value = await api<FacebookGroup[]>('/groups')
  } catch {
    // Tidak kritis: form tetap bisa disimpan tanpa daftar label.
  }
})

const priceIdr = computed(() => {
  const n = parseNumber(form.price)
  return n ? Math.round(n) : null
})
const landArea = computed(() => parseNumber(form.land_area))
const buildingArea = computed(() => parseNumber(form.building_area))
const priceHint = computed(() => {
  if (!priceIdr.value) return ''
  const per = landArea.value ? ` • ± ${formatRupiah(pricePerM2(priceIdr.value, landArea.value))}/m²` : ''
  return `${formatRupiah(priceIdr.value)} (${priceInWords(priceIdr.value)})${per}`
})

/** Data yang dikirim ke API (juga dipakai untuk preview). */
const payload = computed(() => ({
  name: form.name,
  status: form.status,
  property_type: form.property_type,
  property_title: form.property_title,
  location: form.location || null,
  land_area_m2: landArea.value,
  building_area_m2: buildingArea.value,
  certificate: form.certificate || null,
  price_idr: priceIdr.value,
  description: form.description || null,
  highlights: form.highlights || null,
  potentials: form.potentials || null,
  closing_text: form.closing_text || null,
  contact_name: form.contact_name || null,
  contact_phone: form.contact_phone || null,
  listing_label: form.listing_label || null,
  listing_url: form.listing_url || null,
  hashtags: form.hashtags || null,
  group_tags: form.group_tags,
}))

const previewPlatform = ref<Platform>('facebook')
const previewDay = ref(1)
const preview = computed(() => {
  const data: CaptionCampaign = {
    ...payload.value,
    property_title: form.property_title || PROPERTY_TYPE_LABEL[form.property_type],
    price_text: null,
    contact_text: null,
  }
  return buildCaption(data, previewDay.value, previewPlatform.value)
})

const saving = ref(false)
async function submit() {
  saving.value = true
  try {
    const saved = c
      ? await api<Campaign>(`/campaigns/${c.id}`, { method: 'PATCH', body: payload.value })
      : await api<Campaign>('/campaigns', { method: 'POST', body: payload.value })
    toast.show('Kampanye disimpan. Buat ulang jadwal agar caption baru dipakai.')
    emit('saved', saved)
  } catch (e) {
    toast.error(e)
  } finally {
    saving.value = false
  }
}

async function copyPreview() {
  await navigator.clipboard.writeText(preview.value)
  toast.show('Caption preview disalin.')
}

/** Isi contoh sesuai docs/template.md (hanya untuk kampanye baru). */
function fillExample() {
  Object.assign(form, {
    name: 'Tanah 15.000 m² Menganti',
    property_type: 'tanah',
    property_title: 'Tanah 15.000 m² SHM di Menganti, Gresik',
    location: 'Menganti, Gresik, Jawa Timur',
    land_area: '15000',
    building_area: '',
    certificate: 'SHM',
    price: '2300000000',
    potentials:
      'Pengembangan perumahan\nInvestasi tanah jangka panjang\nPengembangan kawasan komersial\nPengembangan kawasan industri (sesuai peruntukan tata ruang)',
    contact_name: 'AGUS (DRCX)',
    contact_phone: '0822-4449-2100',
    listing_label: 'Brighton – Tanah 15.000 m² Menganti',
    listing_url:
      'https://www.brighton.co.id/cari-properti/view/tanah-15-000-m-shm-di-menganti-gresik-potensi-investasi-menj?related=29985',
    hashtags:
      '#TanahDijual #TanahMenganti #PropertiGresik #InvestasiProperti #TanahSHM #TanahSurabaya #InvestasiTanah #AgusProperty',
  })
}
</script>

<template>
  <AppModal :title="c ? 'Edit kampanye' : 'Buat kampanye'" wide @close="emit('close')">
    <div class="campaign-editor">
      <form id="campaign-form" class="campaign-form" @submit.prevent="submit">
        <button v-if="!c" type="button" class="linkbtn" style="justify-self: start" @click="fillExample">
          Isi contoh dari template (Tanah Menganti)
        </button>

        <fieldset>
          <legend>Kampanye</legend>
          <div class="formgrid">
            <div class="field">
              <label for="f-name">Nama kampanye</label>
              <input id="f-name" v-model="form.name" required placeholder="Tanah 15.000 m² Menganti" />
            </div>
            <div class="field">
              <label for="f-status">Status</label>
              <select id="f-status" v-model="form.status">
                <option v-for="s in CAMPAIGN_STATUSES" :key="s" :value="s">{{ CAMPAIGN_STATUS_LABEL[s] }}</option>
              </select>
            </div>
          </div>
        </fieldset>

        <fieldset>
          <legend>Spesifikasi properti</legend>
          <div class="formgrid">
            <div class="field">
              <label for="f-type">Jenis properti</label>
              <select id="f-type" v-model="form.property_type">
                <option v-for="t in PROPERTY_TYPES" :key="t" :value="t">{{ PROPERTY_TYPE_LABEL[t] }}</option>
              </select>
            </div>
            <div class="field">
              <label for="f-cert">Legalitas</label>
              <select id="f-cert" v-model="form.certificate">
                <option value="">— Tidak dicantumkan —</option>
                <option v-for="s in CERTIFICATES" :key="s" :value="s">{{ CERTIFICATE_LABEL[s] }}</option>
              </select>
            </div>
            <div class="field full">
              <label for="f-title">Judul listing</label>
              <input id="f-title" v-model="form.property_title" required placeholder="Tanah 15.000 m² SHM di Menganti, Gresik" />
              <small>Dipakai sebagai judul iklan di OLX/Rumah123.</small>
            </div>
            <div class="field full">
              <label for="f-loc">Lokasi</label>
              <input id="f-loc" v-model="form.location" required placeholder="Menganti, Gresik, Jawa Timur" />
              <small>Format: Kecamatan, Kota, Provinsi. Dua bagian pertama dipakai di judul caption.</small>
            </div>
            <div class="field">
              <label for="f-land">Luas tanah (m²)</label>
              <input id="f-land" v-model="form.land_area" inputmode="decimal" placeholder="15000" />
            </div>
            <div class="field">
              <label for="f-bld">Luas bangunan (m²)</label>
              <input id="f-bld" v-model="form.building_area" inputmode="decimal" placeholder="Kosongkan jika tanah" />
            </div>
            <div class="field full">
              <label for="f-price">Harga penawaran (Rp)</label>
              <input id="f-price" v-model="form.price" inputmode="numeric" placeholder="2300000000" />
              <small v-if="priceHint">{{ priceHint }}</small>
              <small v-else>Angka saja. Harga per m² dihitung otomatis dari luas tanah.</small>
            </div>
            <div class="field full">
              <label for="f-hl">Spesifikasi tambahan</label>
              <textarea id="f-hl" v-model="form.highlights" rows="3" placeholder="Lebar jalan: 8 m&#10;Termasuk 2 unit rumah 7×10" />
              <small>Satu per baris, ditambahkan di bawah SPESIFIKASI PROPERTI.</small>
            </div>
            <div class="field full">
              <label for="f-pot">Potensi pengembangan</label>
              <textarea id="f-pot" v-model="form.potentials" rows="4" placeholder="Pengembangan perumahan&#10;Investasi tanah jangka panjang" />
              <small>Satu per baris.</small>
            </div>
          </div>
        </fieldset>

        <fieldset>
          <legend>Teks promosi</legend>
          <div class="formgrid">
            <div class="field full">
              <label for="f-desc">Paragraf pembuka</label>
              <textarea id="f-desc" v-model="form.description" rows="2" placeholder="Kosongkan untuk otomatis: “Inilah kesempatan memiliki tanah seluas …”" />
            </div>
            <div class="field full">
              <label for="f-close">Kalimat penutup</label>
              <textarea id="f-close" v-model="form.closing_text" rows="2" placeholder="Kosongkan untuk otomatis: “Lahan luas dengan legalitas SHM yang menarik …”" />
            </div>
            <div class="field full">
              <label for="f-tags">Hashtag</label>
              <input id="f-tags" v-model="form.hashtags" placeholder="#TanahDijual #PropertiGresik" />
            </div>
          </div>
        </fieldset>

        <fieldset>
          <legend>Kontak &amp; listing</legend>
          <div class="formgrid">
            <div class="field">
              <label for="f-cname">Nama kontak</label>
              <input id="f-cname" v-model="form.contact_name" placeholder="AGUS (DRCX)" />
            </div>
            <div class="field">
              <label for="f-phone">Telepon / WhatsApp</label>
              <input id="f-phone" v-model="form.contact_phone" inputmode="tel" placeholder="0822-4449-2100" />
            </div>
            <div class="field">
              <label for="f-llabel">Nama listing</label>
              <input id="f-llabel" v-model="form.listing_label" placeholder="Brighton – Tanah 15.000 m² Menganti" />
            </div>
            <div class="field">
              <label for="f-lurl">URL listing</label>
              <input id="f-lurl" v-model="form.listing_url" type="url" placeholder="https://…" />
            </div>
          </div>
          <small class="muted">Link listing hanya dicantumkan di Facebook/Instagram, tidak di OLX/Rumah123.</small>
        </fieldset>

        <fieldset>
          <legend>Grup Facebook sasaran</legend>
          <div v-if="groupTagOptions.length" class="checks">
            <label v-for="t in groupTagOptions" :key="t">
              <input v-model="form.group_tags" type="checkbox" :value="t" /> {{ t }}
            </label>
          </div>
          <small class="muted">
            <template v-if="!groups.length">Belum ada grup. Tambahkan grup dan labelnya di Integrasi Platform.</template>
            <template v-else-if="!groupTagOptions.length">
              Grup belum diberi label; kampanye ini memakai semua grup aktif. Beri label di Integrasi Platform untuk
              menyasar wilayah/jenis tertentu.
            </template>
            <template v-else>
              {{ form.group_tags.length ? `Hanya grup berlabel ${form.group_tags.join(' / ')}` : 'Tidak ada label dipilih: semua grup aktif' }}
              — {{ matchingGroups }} grup aktif cocok. Berlaku saat jadwal dibuat ulang.
            </template>
          </small>
        </fieldset>
      </form>

      <aside class="caption-panel">
        <div class="caption-panel-head">
          <b>Preview caption</b>
          <div class="segmented" role="tablist" aria-label="Platform preview">
            <button
              v-for="p in (['facebook', 'instagram', 'olx', 'rumah123'] as Platform[])"
              :key="p"
              type="button"
              role="tab"
              :aria-selected="previewPlatform === p"
              :class="{ on: previewPlatform === p }"
              @click="previewPlatform = p"
            >
              {{ PLATFORM_LABEL[p] }}
            </button>
          </div>
        </div>
        <div class="caption-panel-tools">
          <label v-if="previewPlatform === 'facebook' || previewPlatform === 'instagram'">
            Variasi hari
            <select v-model.number="previewDay" class="select small-select">
              <option v-for="d in 5" :key="d" :value="d">{{ d }}</option>
            </select>
          </label>
          <span class="muted">{{ preview.length }} karakter</span>
          <button type="button" class="outline small" @click="copyPreview">Salin</button>
        </div>
        <div class="caption-preview">{{ preview }}</div>
      </aside>
    </div>

    <div class="editor-actions">
      <button type="button" class="outline" @click="emit('close')">Batal</button>
      <button class="primary" type="submit" form="campaign-form" :disabled="saving">
        {{ saving ? 'Menyimpan…' : 'Simpan kampanye' }}
      </button>
    </div>
  </AppModal>
</template>

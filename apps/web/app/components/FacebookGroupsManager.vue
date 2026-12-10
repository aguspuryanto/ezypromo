<script setup lang="ts">
import { GROUP_BULK_IMPORT_MAX, normalizeFacebookGroupUrl, type FacebookGroup } from '@ezypromo/shared'

const { api } = useApi()
const toast = useToast()

const groups = ref<FacebookGroup[]>([])
const name = ref('')
const url = ref('')
const saving = ref(false)

const urlValid = computed(() => !url.value.trim() || normalizeFacebookGroupUrl(url.value) !== null)
const canAdd = computed(() => name.value.trim() && url.value.trim() && urlValid.value && !saving.value)

const bulkOpen = ref(false)
const bulkText = ref('')
const importing = ref(false)
const bulkLines = computed(() => bulkText.value.split(/[\s,]+/).filter(Boolean))

const editingId = ref<string | null>(null)
const editName = ref('')

async function load() {
  try {
    groups.value = await api<FacebookGroup[]>('/groups')
  } catch (e) {
    toast.error(e)
  }
}

async function add() {
  saving.value = true
  try {
    await api('/groups', { method: 'POST', body: { name: name.value, url: url.value } })
    name.value = ''
    url.value = ''
    toast.show('Grup ditambahkan.')
    await load()
  } catch (e) {
    toast.error(e)
  } finally {
    saving.value = false
  }
}

async function importBulk() {
  importing.value = true
  try {
    const res = await api<{ added: number; skipped: number; invalid: string[] }>('/groups/bulk', {
      method: 'POST',
      body: { urls: bulkLines.value },
    })
    const parts = [`${res.added} grup ditambahkan`]
    if (res.skipped) parts.push(`${res.skipped} sudah ada`)
    if (res.invalid.length) parts.push(`${res.invalid.length} URL tidak valid dilewati`)
    toast.show(`${parts.join(', ')}.`)
    // Sisakan hanya URL yang tidak valid agar bisa diperbaiki.
    bulkText.value = res.invalid.join('\n')
    if (!res.invalid.length) bulkOpen.value = false
    await load()
  } catch (e) {
    toast.error(e)
  } finally {
    importing.value = false
  }
}

function startRename(g: FacebookGroup) {
  editingId.value = g.id
  editName.value = g.name
}

async function saveRename(g: FacebookGroup) {
  const next = editName.value.trim()
  if (!next || next === g.name) {
    editingId.value = null
    return
  }
  try {
    await api(`/groups/${g.id}`, { method: 'PATCH', body: { name: next } })
    editingId.value = null
    toast.show('Nama grup diperbarui.')
    await load()
  } catch (e) {
    toast.error(e)
  }
}

async function toggle(g: FacebookGroup) {
  try {
    await api(`/groups/${g.id}`, { method: 'PATCH', body: { active: !g.active } })
    await load()
  } catch (e) {
    toast.error(e)
  }
}

async function remove(g: FacebookGroup) {
  if (!confirm(`Hapus grup "${g.name}"? Riwayat posting ke grup ini juga ikut terhapus.`)) return
  try {
    await api(`/groups/${g.id}`, { method: 'DELETE' })
    toast.show('Grup dihapus.')
    await load()
  } catch (e) {
    toast.error(e)
  }
}

onMounted(load)
</script>

<template>
  <div class="panel" style="margin-top: 16px">
    <h3>Grup Facebook — posting berbantuan</h3>
    <p class="muted">
      Meta tidak menyediakan API untuk posting ke grup, dan aplikasi ini tidak login atau mengotomasi akun Facebook
      Anda. Simpan grup tempat Anda biasa berpromosi; di Antrean, tombol <b>Grup FB</b> membantu menyalin caption,
      membuka tiap grup, dan mencatat grup yang sudah diposting. Patuhi aturan masing-masing grup.
    </p>
    <form class="formgrid" style="margin-bottom: 14px" @submit.prevent="canAdd && add()">
      <div class="field">
        <label for="group-name">Nama grup</label>
        <input id="group-name" v-model="name" maxlength="200" placeholder="Jual Beli Tanah Surabaya" />
      </div>
      <div class="field">
        <label for="group-url">URL grup</label>
        <input id="group-url" v-model="url" inputmode="url" placeholder="https://www.facebook.com/groups/namagrup" />
        <small v-if="!urlValid" class="error-text">Gunakan URL seperti https://www.facebook.com/groups/namagrup</small>
      </div>
      <div class="actions field full">
        <button class="primary" type="submit" :disabled="!canAdd">{{ saving ? 'Menyimpan…' : 'Tambah grup' }}</button>
        <button class="outline" type="button" @click="bulkOpen = !bulkOpen">
          {{ bulkOpen ? 'Tutup impor massal' : 'Impor banyak URL' }}
        </button>
      </div>
    </form>
    <div v-if="bulkOpen" class="field" style="margin-bottom: 14px">
      <label for="group-bulk">Tempel URL grup (satu per baris, maks. {{ GROUP_BULK_IMPORT_MAX }})</label>
      <textarea
        id="group-bulk"
        v-model="bulkText"
        rows="6"
        placeholder="https://www.facebook.com/groups/1492453220970136&#10;https://www.facebook.com/groups/infopropertisurabayasidoarjogresik"
      />
      <small>
        Nama diisi otomatis dari URL; ganti lewat tombol <b>Ganti nama</b>. URL yang sudah tersimpan dilewati.
      </small>
      <div class="actions">
        <button
          class="primary"
          :disabled="importing || !bulkLines.length || bulkLines.length > GROUP_BULK_IMPORT_MAX"
          @click="importBulk"
        >
          {{ importing ? 'Mengimpor…' : `Impor ${bulkLines.length} URL` }}
        </button>
      </div>
    </div>
    <table v-if="groups.length" class="table">
      <thead><tr><th>Grup</th><th>URL</th><th>Status</th><th /></tr></thead>
      <tbody>
        <tr v-for="g in groups" :key="g.id">
          <td>
            <form v-if="editingId === g.id" class="actions" @submit.prevent="saveRename(g)">
              <input
                v-model="editName"
                class="select"
                style="min-width: 180px; flex: 1"
                maxlength="200"
                aria-label="Nama grup"
                @keydown.esc="editingId = null"
              />
              <button class="primary small" type="submit" :disabled="!editName.trim()">Simpan</button>
              <button class="outline small" type="button" @click="editingId = null">Batal</button>
            </form>
            <template v-else>{{ g.name }}</template>
          </td>
          <td><a :href="g.url" target="_blank" rel="noopener"><small class="muted">{{ g.url }}</small></a></td>
          <td><span class="pill" :class="g.active ? 'done' : ''">{{ g.active ? 'Aktif' : 'Nonaktif' }}</span></td>
          <td>
            <div class="actions">
              <button v-if="editingId !== g.id" class="outline small" @click="startRename(g)">Ganti nama</button>
              <button class="outline small" @click="toggle(g)">{{ g.active ? 'Nonaktifkan' : 'Aktifkan' }}</button>
              <button class="danger small" @click="remove(g)">Hapus</button>
            </div>
          </td>
        </tr>
      </tbody>
    </table>
    <div v-else class="muted">Belum ada grup tersimpan.</div>
  </div>
</template>

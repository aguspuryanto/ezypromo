<script setup lang="ts">
import { normalizeFacebookGroupUrl, type FacebookGroup } from '@ezypromo/shared'

const { api } = useApi()
const toast = useToast()

const groups = ref<FacebookGroup[]>([])
const name = ref('')
const url = ref('')
const saving = ref(false)

const urlValid = computed(() => !url.value.trim() || normalizeFacebookGroupUrl(url.value) !== null)
const canAdd = computed(() => name.value.trim() && url.value.trim() && urlValid.value && !saving.value)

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
      </div>
    </form>
    <table v-if="groups.length" class="table">
      <thead><tr><th>Grup</th><th>URL</th><th>Status</th><th /></tr></thead>
      <tbody>
        <tr v-for="g in groups" :key="g.id">
          <td>{{ g.name }}</td>
          <td><a :href="g.url" target="_blank" rel="noopener"><small class="muted">{{ g.url }}</small></a></td>
          <td><span class="pill" :class="g.active ? 'done' : ''">{{ g.active ? 'Aktif' : 'Nonaktif' }}</span></td>
          <td>
            <div class="actions">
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

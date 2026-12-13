<script setup lang="ts">
import { PERSONAL_PLATFORMS, PLATFORMS, PLATFORM_LABEL, isApiPlatform, type Campaign, type Platform } from '@ezypromo/shared'

const props = defineProps<{ campaign: Campaign }>()
const emit = defineEmits<{ close: []; done: [created: number] }>()
const { api } = useApi()
const toast = useToast()

/**
 * Kanal yang dimatikan pengguna diingat di browser. Yang disimpan adalah kanal yang TIDAK dipilih,
 * sehingga kanal baru (fitur berikutnya) otomatis tercentang.
 */
const STORAGE_KEY = 'ezypromo.schedule.excluded'

function savedPlatforms(): Platform[] {
  try {
    const excluded = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '[]')
    if (Array.isArray(excluded)) return PLATFORMS.filter((p) => !excluded.includes(p))
  } catch {}
  return [...PLATFORMS]
}

const platforms = ref<Platform[]>(savedPlatforms())
const startDate = ref(dateKey(new Date()))
const days = ref(30)
const saving = ref(false)

function hint(p: Platform) {
  if (isApiPlatform(p)) return 'otomatis jika akun terhubung'
  if (PERSONAL_PLATFORMS.includes(p)) return 'berbantuan: Kit Bagikan'
  if (p === 'facebook_group') return 'berbantuan: rotasi grup harian'
  return 'manual'
}

async function submit() {
  if (!platforms.value.length) return toast.show('Pilih minimal satu kanal.', 'error')
  saving.value = true
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(PLATFORMS.filter((p) => !platforms.value.includes(p))))
    const res = await api<{ created: number; groupTasks: number; groupWarning: string | null }>(`/campaigns/${props.campaign.id}/schedule`, {
      method: 'POST',
      body: { platforms: platforms.value, startDate: startDate.value, days: days.value },
    })
    if (res.groupWarning) toast.show(`${res.created} jadwal dibuat. ${res.groupWarning}`, 'error')
    else
      toast.show(
        `${res.created} jadwal dibuat${res.groupTasks ? `, termasuk ${res.groupTasks} tugas grup` : ''}. Periksa kalender dan antrean.`,
      )
    emit('done', res.created)
  } catch (e) {
    toast.error(e)
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <AppModal :title="`Buat jadwal — ${campaign.name}`" @close="emit('close')">
    <form @submit.prevent="submit">
      <div class="field">
        <label>Kanal promosi</label>
        <div class="checks">
          <label v-for="p in PLATFORMS" :key="p">
            <input v-model="platforms" type="checkbox" :value="p" />
            {{ PLATFORM_LABEL[p] }} <small class="muted">({{ hint(p) }})</small>
          </label>
        </div>
      </div>
      <div class="formgrid" style="margin-top: 14px">
        <div class="field">
          <label for="s-start">Mulai tanggal</label>
          <input id="s-start" v-model="startDate" type="date" required />
        </div>
        <div class="field">
          <label for="s-days">Durasi</label>
          <select id="s-days" v-model.number="days">
            <option v-for="d in [7, 14, 30, 60, 90]" :key="d" :value="d">{{ d }} hari</option>
          </select>
        </div>
      </div>
      <p class="notice" style="margin: 14px 0 0">
        Jadwal yang belum terbit untuk kampanye ini akan diganti. Jadwal yang sudah terbit tetap disimpan.
      </p>
      <div class="actions" style="margin-top: 16px; justify-content: flex-end">
        <button type="button" class="outline" @click="emit('close')">Batal</button>
        <button class="primary" type="submit" :disabled="saving">{{ saving ? 'Membuat…' : 'Buat jadwal' }}</button>
      </div>
    </form>
  </AppModal>
</template>

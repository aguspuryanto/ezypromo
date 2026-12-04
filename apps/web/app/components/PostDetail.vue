<script setup lang="ts">
import { PLATFORM_LABEL, POST_STATUS_LABEL, type ScheduledPost } from '@ezypromo/shared'

const props = defineProps<{ post: ScheduledPost }>()
const emit = defineEmits<{ close: []; changed: [] }>()
const { api } = useApi()
const toast = useToast()

interface Log {
  id: string
  event_type: string
  message: string | null
  created_at: string
}

const caption = ref(props.post.caption)
const logs = ref<Log[]>([])
const saving = ref(false)
const editable = computed(() => !['published', 'processing'].includes(props.post.status))

async function save() {
  saving.value = true
  try {
    await api(`/posts/${props.post.id}`, { method: 'PATCH', body: { caption: caption.value } })
    toast.show('Caption disimpan.')
    emit('changed')
  } catch (e) {
    toast.error(e)
  } finally {
    saving.value = false
  }
}

onMounted(async () => {
  try {
    logs.value = await api<Log[]>(`/posts/${props.post.id}/logs`)
  } catch (e) {
    toast.error(e)
  }
})
</script>

<template>
  <AppModal :title="`${PLATFORM_LABEL[post.platform]} — ${fmtDate(post.scheduled_at)} ${fmtTime(post.scheduled_at)} WIB`" @close="emit('close')">
    <p>
      <span class="pill" :class="pillClass(post.status)">{{ POST_STATUS_LABEL[post.status] }}</span>
      <span class="muted"> {{ post.campaigns?.name }}</span>
    </p>
    <div v-if="post.last_error" class="notice error">{{ post.last_error }}</div>
    <img v-if="post.media_assets?.public_url" :src="post.media_assets.public_url" alt="" style="max-width: 100%; max-height: 200px; border-radius: 10px" />
    <div class="field" style="margin-top: 12px">
      <label for="caption">Caption</label>
      <textarea id="caption" v-model="caption" :readonly="!editable" rows="10" />
    </div>
    <div v-if="editable" class="actions" style="margin-top: 10px">
      <button class="primary" :disabled="saving || caption === post.caption" @click="save">Simpan caption</button>
    </div>
    <h3 style="margin: 20px 0 8px; font-size: 14px">Riwayat</h3>
    <table v-if="logs.length" class="table">
      <tbody>
        <tr v-for="l in logs" :key="l.id">
          <td style="white-space: nowrap">{{ fmtDate(l.created_at) }} {{ fmtTime(l.created_at) }}</td>
          <td><b>{{ l.event_type }}</b><br /><small class="muted">{{ l.message }}</small></td>
        </tr>
      </tbody>
    </table>
    <div v-else class="muted">Belum ada riwayat.</div>
  </AppModal>
</template>

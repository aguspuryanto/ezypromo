<script setup lang="ts">
import { PLATFORM_LABEL, type PlatformAccount } from '@ezypromo/shared'

const route = useRoute()
const router = useRouter()
const { api } = useApi()
const toast = useToast()

const accounts = ref<PlatformAccount[]>([])
const metaConfigured = ref(false)
const connecting = ref(false)
const banner = ref<{ type: 'success' | 'error'; text: string } | null>(null)

const metaAccounts = computed(() => accounts.value.filter((a) => a.platform === 'facebook' || a.platform === 'instagram'))

async function load() {
  try {
    const res = await api<{ metaConfigured: boolean; accounts: PlatformAccount[] }>('/platforms')
    accounts.value = res.accounts
    metaConfigured.value = res.metaConfigured
  } catch (e) {
    toast.error(e)
  }
}

async function connectMeta() {
  connecting.value = true
  try {
    const { url } = await api<{ url: string }>('/platforms/meta/connect')
    window.location.href = url
  } catch (e) {
    toast.error(e)
    connecting.value = false
  }
}

async function disconnect(a: PlatformAccount) {
  if (!confirm(`Putuskan ${PLATFORM_LABEL[a.platform]} "${a.account_label}"? Token akan dihapus dari server.`)) return
  try {
    await api(`/platforms/${a.id}`, { method: 'DELETE' })
    toast.show('Akun diputuskan.')
    await load()
  } catch (e) {
    toast.error(e)
  }
}

onMounted(async () => {
  const q = route.query
  if (q.meta === 'connected') {
    banner.value = { type: 'success', text: `Meta terhubung: ${q.pages ?? 0} Facebook Page, ${q.ig ?? 0} akun Instagram.` }
  } else if (q.meta === 'error') {
    banner.value = { type: 'error', text: `Gagal menghubungkan Meta: ${q.message ?? 'kesalahan tidak diketahui'}` }
  }
  if (q.meta) router.replace({ query: {} })
  await load()
})
</script>

<template>
  <section>
    <div class="heading">
      <div>
        <h1>Integrasi platform</h1>
        <p>Konfigurasi kanal dan metode publikasi.</p>
      </div>
    </div>

    <div v-if="banner" class="notice" :class="banner.type">{{ banner.text }}</div>
    <!-- <div class="notice">
      Token akses Meta disimpan terenkripsi (AES-256-GCM) di server dan tidak pernah dikirim ke browser.
    </div> -->

    <div class="panel">
      <h3>Facebook & Instagram — Meta Graph API</h3>
      <p class="muted">
        Memerlukan Facebook Page, akun Instagram Professional (Business/Creator) yang terhubung ke Page, serta Meta App
        dengan permission <code>pages_manage_posts</code> dan <code>instagram_content_publish</code> yang sudah disetujui. Kunjungi situs <a href="https://developers.facebook.com/" target="_blank">Meta for Developers</a> dan masuk menggunakan akun Facebook yang mengelola Page Anda
      </p>
      <div class="actions" style="margin-bottom: 14px">
        <button class="primary" :disabled="!metaConfigured || connecting" @click="connectMeta">
          {{ connecting ? 'Mengalihkan…' : metaAccounts.length ? 'Hubungkan ulang Meta' : 'Hubungkan akun Meta' }}
        </button>
        <span v-if="!metaConfigured" class="pill failed">META_APP_ID / META_APP_SECRET belum diatur di server</span>
      </div>
      <table v-if="metaAccounts.length" class="table">
        <thead><tr><th>Platform</th><th>Akun</th><th>ID</th><th>Status</th><th /></tr></thead>
        <tbody>
          <tr v-for="a in metaAccounts" :key="a.id">
            <td>{{ PLATFORM_LABEL[a.platform] }}</td>
            <td>{{ a.account_label }}</td>
            <td><small class="muted">{{ a.external_account_id }}</small></td>
            <td><span class="pill" :class="a.status === 'connected' ? 'done' : 'failed'">{{ a.status === 'expired' ? 'perlu hubungkan ulang' : a.status }}</span></td>
            <td><button class="danger small" @click="disconnect(a)">Putuskan</button></td>
          </tr>
        </tbody>
      </table>
      <div v-else class="muted">Belum ada akun Meta terhubung. Posting Facebook/Instagram akan masuk antrean manual.</div>

      <hr style="border: 0; border-top: 1px solid var(--line); margin: 18px 0" />
      <h3>OLX & Rumah123</h3>
      <p class="muted">
        Tidak ada API publikasi resmi, jadi aplikasi tidak melakukan login, scraping, atau submit otomatis. Saat jadwal
        tiba, posting berubah menjadi <b>Perlu posting</b>; salin caption dan unggah materi di situs/aplikasi resmi, lalu
        tandai selesai.
      </p>
      <div class="actions">
        <span class="pill manual">OLX: manual</span>
        <span class="pill manual">Rumah123: manual</span>
      </div>
    </div>

    <FacebookGroupsManager />
  </section>
</template>

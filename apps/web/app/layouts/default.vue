<script setup lang="ts">
const route = useRoute()
const { $supabase } = useNuxtApp()
const email = ref('')

const nav = [
  { to: '/', label: 'Dashboard', icon: '▦' },
  { to: '/campaigns', label: 'Kampanye', icon: '▣' },
  { to: '/calendar', label: 'Kalender 30 Hari', icon: '▦' },
  { to: '/queue', label: 'Antrean Publikasi', icon: '◷' },
  { to: '/settings', label: 'Integrasi Platform', icon: '⚙' },
]
const title = computed(() => nav.find((n) => n.to === route.path)?.label ?? 'EzyPromo 30')

onMounted(async () => {
  const { data } = await $supabase.auth.getUser()
  email.value = data.user?.email ?? ''
})

async function logout() {
  await $supabase.auth.signOut()
  await navigateTo('/login')
}
</script>

<template>
  <div class="app">
    <aside class="side">
      <div class="brand">
        <div class="logo">E</div>
        <div><b>EzyPromo 30</b><small>PROPERTY CAMPAIGN MANAGER</small></div>
      </div>
      <nav class="nav">
        <NuxtLink v-for="n in nav" :key="n.to" :to="n.to">{{ n.icon }} &nbsp; {{ n.label }}</NuxtLink>
      </nav>
      <div class="side-note">
        <b>Mode publikasi</b><br />
        Facebook/Instagram: otomatis via Meta Graph API setelah akun terhubung.<br /><br />
        Profil Facebook & Instagram pribadi: Kit Bagikan (dari HP langsung ke aplikasi).<br /><br />
        OLX/Rumah123: antrean manual dengan pengingat.
      </div>
    </aside>
    <main class="main">
      <header class="top">
        <div>
          <b>{{ title }}</b><br /><small>Kelola promosi properti dari satu tempat</small>
        </div>
        <div class="user">
          <span v-if="email">{{ email }}</span>
          <button class="outline small" @click="logout">Keluar</button>
        </div>
      </header>
      <div class="content">
        <slot />
      </div>
    </main>
  </div>
</template>

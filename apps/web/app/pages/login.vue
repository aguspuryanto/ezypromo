<script setup lang="ts">
definePageMeta({ layout: false })

const { $supabase } = useNuxtApp()
const mode = ref<'login' | 'register'>('login')
const email = ref('')
const password = ref('')
const loading = ref(false)
const error = ref('')
const info = ref('')

async function submit() {
  loading.value = true
  error.value = ''
  info.value = ''
  try {
    if (mode.value === 'login') {
      const { error: err } = await $supabase.auth.signInWithPassword({ email: email.value, password: password.value })
      if (err) throw err
      await navigateTo('/')
    } else {
      const { data, error: err } = await $supabase.auth.signUp({ email: email.value, password: password.value })
      if (err) throw err
      if (data.session) await navigateTo('/')
      else info.value = 'Akun dibuat. Cek email Anda untuk konfirmasi, lalu masuk.'
    }
  } catch (e) {
    error.value = e instanceof Error ? e.message : 'Gagal masuk'
  } finally {
    loading.value = false
  }
}
</script>

<template>
  <div class="login">
    <div class="panel">
      <div class="brand">
        <div class="logo">E</div>
        <div><b>EzyPromo 30</b><small>PROPERTY CAMPAIGN MANAGER</small></div>
      </div>
      <form @submit.prevent="submit">
        <div class="field">
          <label for="email">Email</label>
          <input id="email" v-model="email" type="email" autocomplete="email" required />
        </div>
        <div class="field">
          <label for="password">Kata sandi</label>
          <input
            id="password"
            v-model="password"
            type="password"
            minlength="8"
            :autocomplete="mode === 'login' ? 'current-password' : 'new-password'"
            required
          />
        </div>
        <p v-if="error" class="error-text">{{ error }}</p>
        <div v-if="info" class="notice success">{{ info }}</div>
        <button class="primary" type="submit" :disabled="loading">
          {{ loading ? 'Memproses…' : mode === 'login' ? 'Masuk' : 'Daftar' }}
        </button>
        <button type="button" class="linkbtn" @click="mode = mode === 'login' ? 'register' : 'login'">
          {{ mode === 'login' ? 'Belum punya akun? Daftar' : 'Sudah punya akun? Masuk' }}
        </button>
      </form>
    </div>
  </div>
</template>

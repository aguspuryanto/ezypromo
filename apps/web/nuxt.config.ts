// Dashboard internal: SPA (ssr: false). Semua data lewat API Hono dengan JWT Supabase.
// Hanya nilai PUBLIK yang boleh ada di sini (anon key aman untuk browser).
export default defineNuxtConfig({
  compatibilityDate: '2026-01-01',
  ssr: false,
  devtools: { enabled: false },
  css: ['~/assets/css/main.css'],
  app: {
    head: {
      title: 'EzyPromo 30 — Property Campaign Manager',
      htmlAttrs: { lang: 'id' },
      meta: [{ name: 'viewport', content: 'width=device-width, initial-scale=1' }],
    },
  },
  runtimeConfig: {
    public: {
      // Override via NUXT_PUBLIC_API_BASE, NUXT_PUBLIC_SUPABASE_URL, NUXT_PUBLIC_SUPABASE_ANON_KEY
      apiBase: 'http://localhost:8787',
      supabaseUrl: 'http://127.0.0.1:54321',
      supabaseAnonKey: '',
    },
  },
})

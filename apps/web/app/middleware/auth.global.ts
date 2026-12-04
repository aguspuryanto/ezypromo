export default defineNuxtRouteMiddleware(async (to) => {
  const { $supabase } = useNuxtApp()
  const { data } = await $supabase.auth.getSession()
  const loggedIn = Boolean(data.session)

  if (!loggedIn && to.path !== '/login') return navigateTo('/login')
  if (loggedIn && to.path === '/login') return navigateTo('/')
})

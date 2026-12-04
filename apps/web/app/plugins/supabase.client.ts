import { createClient } from '@supabase/supabase-js'

/** Supabase dipakai di browser hanya untuk Auth + upload via signed URL dari backend. */
export default defineNuxtPlugin(() => {
  const { supabaseUrl, supabaseAnonKey } = useRuntimeConfig().public
  const supabase = createClient(supabaseUrl, supabaseAnonKey, {
    auth: { persistSession: true, autoRefreshToken: true },
  })
  return { provide: { supabase } }
})

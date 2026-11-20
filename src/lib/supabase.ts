import { createClient } from '@supabase/supabase-js'
import type { Database } from './database.types'
import { validateEnv } from './env'

export const env = validateEnv(import.meta.env, import.meta.env.DEV)

export const supabase = createClient<Database>(env.supabaseUrl, env.supabaseAnonKey, {
  // PKCE: el inicio de sesión social y los enlaces de correo canjean un código de un solo uso en lugar de dejar tokens en la URL.
  auth: { persistSession: true, autoRefreshToken: true, flowType: 'pkce' },
})

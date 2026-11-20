export type AppEnv = 'local' | 'production' | 'staging'

export interface RawEnv {
  VITE_APP_ENV?: string
  VITE_SUPABASE_URL?: string
  VITE_SUPABASE_ANON_KEY?: string
  /** Referencia del proyecto Supabase que ESTE despliegue debe usar. Obligatoria en staging; opcional (pero comprobada si existe) en producción. */
  VITE_EXPECTED_SUPABASE_REF?: string
}

export interface EnvConfig {
  appEnv: AppEnv
  supabaseUrl: string
  supabaseAnonKey: string
}

/** Referencia del proyecto de producción. No es un secreto: sirve para que ningún otro entorno pueda apuntar a él. */
export const REF_PRODUCCION = 'etdmfawgyavkfpulenpu'

const LOCAL_HOSTS = new Set(['127.0.0.1', 'localhost', '[::1]'])

function isLocalUrl(url: string): boolean {
  try {
    return LOCAL_HOSTS.has(new URL(url).hostname)
  } catch {
    return false
  }
}

/** Referencia de un proyecto alojado (https://<ref>.supabase.co) o null si la URL no tiene esa forma. */
export function projectRef(url: string): string | null {
  try {
    const u = new URL(url)
    if (u.protocol !== 'https:') return null
    const m = /^([a-z0-9]{20})\.supabase\.co$/.exec(u.hostname)
    return m ? m[1] : null
  } catch {
    return null
  }
}

/** Decodifica la carga útil de un JWT (sin verificar la firma): solo para detectar una clave privilegiada pegada por error. */
function jwtRole(token: string): string | null {
  const parts = token.split('.')
  if (parts.length !== 3) return null
  try {
    const json = atob(parts[1].replace(/-/g, '+').replace(/_/g, '/'))
    const role = (JSON.parse(json) as { role?: unknown }).role
    return typeof role === 'string' ? role : null
  } catch {
    return null
  }
}

/** Lo que llega al navegador es público: una clave privilegiada aquí es una fuga. */
function assertPublicKey(key: string): void {
  if (/^sb_secret_/.test(key) || jwtRole(key) === 'service_role') {
    throw new Error('Bloqueado: VITE_SUPABASE_ANON_KEY contiene una clave privilegiada. Usa solo la clave pública (anon/publishable).')
  }
}

/**
 * Valida el entorno y bloquea combinaciones peligrosas:
 * - modo desarrollo solo contra Supabase local;
 * - build de producción nunca contra una URL local;
 * - staging solo contra un proyecto alojado, por https, con referencia declarada y distinta de la de producción;
 * - ningún entorno acepta una clave privilegiada en las variables públicas.
 */
export function validateEnv(raw: RawEnv, isDev: boolean): EnvConfig {
  const appEnv = raw.VITE_APP_ENV
  if (appEnv !== 'local' && appEnv !== 'production' && appEnv !== 'staging') {
    throw new Error('VITE_APP_ENV debe ser "local", "staging" o "production". Revisa tu .env.local.')
  }
  const url = raw.VITE_SUPABASE_URL
  const key = raw.VITE_SUPABASE_ANON_KEY
  if (!url || !key) {
    throw new Error('Faltan VITE_SUPABASE_URL o VITE_SUPABASE_ANON_KEY. Copia .env.example a .env.local.')
  }
  assertPublicKey(key)
  const local = isLocalUrl(url)
  if (isDev && (appEnv !== 'local' || !local)) {
    throw new Error('Bloqueado: el modo desarrollo solo puede conectarse a Supabase local (127.0.0.1).')
  }
  if (appEnv === 'local' && !local) {
    throw new Error('Bloqueado: VITE_APP_ENV=local exige una URL de Supabase local.')
  }
  if (appEnv === 'production' && local) {
    throw new Error('Bloqueado: producción no puede apuntar a una URL local.')
  }
  const expected = raw.VITE_EXPECTED_SUPABASE_REF?.trim()
  const ref = projectRef(url)
  if (appEnv === 'staging') {
    if (local) throw new Error('Bloqueado: staging no puede apuntar a una URL local.')
    if (!ref) throw new Error('Bloqueado: staging exige una URL https://<referencia>.supabase.co.')
    if (ref === REF_PRODUCCION) throw new Error('Bloqueado: staging no puede apuntar al proyecto de producción.')
    if (!expected) throw new Error('Falta VITE_EXPECTED_SUPABASE_REF: staging debe declarar la referencia exacta de su proyecto.')
    if (expected === REF_PRODUCCION) throw new Error('Bloqueado: VITE_EXPECTED_SUPABASE_REF de staging no puede ser la de producción.')
  }
  if (appEnv === 'local' && expected) {
    throw new Error('VITE_EXPECTED_SUPABASE_REF no aplica al entorno local; elimínala de .env.local.')
  }
  if (expected && ref !== expected) {
    throw new Error('Bloqueado: la URL de Supabase no corresponde a la referencia esperada (VITE_EXPECTED_SUPABASE_REF).')
  }
  return { appEnv, supabaseUrl: url, supabaseAnonKey: key }
}

import { supabase } from '@/lib/supabase'

export type IdProveedor = 'google' | 'facebook'
export const NOMBRES_PROVEEDOR: Record<IdProveedor, string> = { google: 'Google', facebook: 'Facebook' }

/**
 * Proveedores con acceso habilitado en ESTE despliegue: `VITE_OAUTH_PROVIDERS="google,facebook"`. Por defecto ninguno (sin credenciales oficiales
 * configuradas en Supabase el botón no debe existir). La variable solo decide qué botones se muestran; la autorización real vive en Supabase.
 */
export function proveedoresHabilitados(valor: string | undefined = (import.meta.env as Record<string, string | undefined>).VITE_OAUTH_PROVIDERS): ReadonlySet<IdProveedor> {
  const out = new Set<IdProveedor>()
  for (const p of (valor ?? '').split(',')) {
    const id = p.trim().toLowerCase()
    if (id === 'google' || id === 'facebook') out.add(id)
  }
  return out
}

/** Destino al que el proveedor devuelve a la persona. Solo este origen y esta ruta: nunca un valor recibido de la URL. */
export const rutaCallback = () => `${window.location.origin}/auth/callback`

const CLAVE_PROVEEDOR = 'gd-oauth-proveedor'
/** Recuerda qué proveedor se usó para poder nombrarlo en el mensaje del retorno (solo dura la pestaña). */
export function recordarProveedor(id: IdProveedor) { try { sessionStorage.setItem(CLAVE_PROVEEDOR, id) } catch { /* sin almacenamiento: el mensaje dice «el proveedor» */ } }
export function proveedorRecordado(): IdProveedor | undefined {
  try { const v = sessionStorage.getItem(CLAVE_PROVEEDOR); return v === 'google' || v === 'facebook' ? v : undefined } catch { return undefined }
}

export async function iniciarOAuth(id: IdProveedor): Promise<{ error: string | null }> {
  recordarProveedor(id)
  try {
    const { error } = await supabase.auth.signInWithOAuth({
      provider: id,
      options: { redirectTo: rutaCallback(), scopes: id === 'google' ? 'openid email profile' : 'email public_profile' },
    })
    return { error: error ? mensajeErrorOAuth({ error_code: error.code ?? '', error_description: error.message }, id) : null }
  } catch {
    return { error: 'No se pudo conectar con el servidor. Revisa tu conexión e inténtalo de nuevo.' }
  }
}

/** Vincula un proveedor a la cuenta con sesión iniciada (el proveedor devuelve a /auth/callback?vinculo=1). */
export async function vincularOAuth(id: IdProveedor): Promise<{ error: string | null }> {
  recordarProveedor(id)
  try {
    const { error } = await supabase.auth.linkIdentity({ provider: id, options: { redirectTo: `${rutaCallback()}?vinculo=1` } })
    return { error: error ? mensajeErrorOAuth({ error_code: error.code ?? '', error_description: error.message }, id) : null }
  } catch {
    return { error: 'No se pudo conectar con el servidor. Revisa tu conexión e inténtalo de nuevo.' }
  }
}

/**
 * Traduce un error de OAuth a un mensaje claro. Nunca muestra el texto crudo del proveedor (puede incluir datos internos).
 * Los parámetros llegan en la consulta o en el fragmento de la URL de retorno.
 */
export function mensajeErrorOAuth(p: { error?: string | null; error_code?: string | null; error_description?: string | null }, id?: IdProveedor): string {
  const nombre = id ? NOMBRES_PROVEEDOR[id] : 'el proveedor'
  const codigo = `${p.error_code ?? ''} ${p.error ?? ''}`.toLowerCase()
  const detalle = (p.error_description ?? '').toLowerCase()
  if (/signup_disabled|otp_disabled/.test(codigo) || /signups? not allowed|signup.*disabled/.test(detalle)) return 'Por ahora el registro no está abierto. Si ya tienes cuenta, entra con tu correo y vincula este método desde Configuración.'
  if (/access_denied|user_cancel|cancel/.test(codigo) || /denied|cancel/.test(detalle)) return `Cancelaste el acceso con ${nombre}. Puedes intentarlo de nuevo o entrar con tu correo.`
  if (/identity_already_exists/.test(codigo)) return `Esa cuenta de ${nombre} ya está vinculada a otro usuario.`
  if (/provider_disabled|validation_failed/.test(codigo) && /provider|enabled/.test(detalle)) return `El acceso con ${nombre} no está disponible por ahora.`
  if (/email|verified|correo/.test(detalle) || /email/.test(codigo)) return `${nombre} no compartió un correo verificado. Verifica tu correo allí o usa otro método de acceso.`
  if (/manual_linking_disabled/.test(codigo)) return 'La vinculación de cuentas no está disponible por ahora.'
  if (/over_request_rate_limit|rate/.test(codigo)) return 'Demasiados intentos. Espera unos minutos e inténtalo de nuevo.'
  return `No se pudo completar el acceso con ${nombre}. Inténtalo de nuevo o entra con tu correo.`
}

/** Lee los parámetros de error de la URL de retorno (consulta y fragmento). */
export function errorDeUrl(search: string, hash: string): { error?: string; error_code?: string; error_description?: string } | null {
  const q = new URLSearchParams(search)
  const h = new URLSearchParams(hash.replace(/^#/, ''))
  const get = (k: string) => q.get(k) ?? h.get(k) ?? undefined
  const error = get('error'), error_code = get('error_code'), error_description = get('error_description')
  return error || error_code ? { error, error_code, error_description } : null
}

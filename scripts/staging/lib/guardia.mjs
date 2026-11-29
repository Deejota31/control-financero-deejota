// Guardia de seguridad para TODO script que algún día toque un Supabase remoto (staging). Principio: negar por defecto.
//  · Nunca produce ni muestra secretos. Solo trabaja con la URL del proyecto y con comparaciones.
//  · Rechaza cualquier proyecto cuya referencia sea la de producción, o que no esté en la lista explícita de staging autorizados.
//  · Exige una confirmación explícita (variable de entorno) en cada ejecución que no sea de solo lectura local.
// Este módulo NO realiza ninguna conexión de red.

/** Referencia del proyecto de PRODUCCIÓN (no es un secreto; sirve para negarla). */
export const REF_PRODUCCION = 'etdmfawgyavkfpulenpu'

const HOSTS_LOCALES = new Set(['127.0.0.1', 'localhost', '[::1]'])

export class ErrorDeGuardia extends Error {}

/** Extrae la referencia del proyecto de una URL https://<ref>.supabase.co. Devuelve null si no tiene esa forma. */
export function referenciaDeUrl(url) {
  try {
    const u = new URL(url)
    const m = /^([a-z0-9]{20})\.supabase\.co$/.exec(u.hostname)
    return m ? m[1] : null
  } catch {
    return null
  }
}

/**
 * Valida que `url` sea un proyecto de STAGING autorizado.
 * @param {string} url  URL de Supabase
 * @param {{ referenciasAutorizadas?: string[] }} opciones  Referencias de staging permitidas (lista blanca explícita)
 */
export function exigirStaging(url, { referenciasAutorizadas = [] } = {}) {
  let host = ''
  try { host = new URL(url).hostname } catch { throw new ErrorDeGuardia('La URL de Supabase no es válida.') }
  if (HOSTS_LOCALES.has(host)) throw new ErrorDeGuardia('La URL es local; esto es para staging remoto.')
  const ref = referenciaDeUrl(url)
  if (!ref) throw new ErrorDeGuardia('La URL no tiene la forma https://<ref>.supabase.co.')
  if (ref === REF_PRODUCCION) throw new ErrorDeGuardia('BLOQUEADO: la URL apunta al proyecto de PRODUCCIÓN.')
  if (referenciasAutorizadas.length === 0) throw new ErrorDeGuardia('No hay ninguna referencia de staging autorizada (STAGING_REF).')
  if (!referenciasAutorizadas.includes(ref)) throw new ErrorDeGuardia('La referencia del proyecto no está en la lista de staging autorizados.')
  return ref
}

/** Exige la confirmación explícita de la persona para ejecuciones con efectos remotos. */
export function exigirConfirmacion(env = process.env) {
  if (env.CONFIRMO_STAGING !== 'si-es-staging') throw new ErrorDeGuardia('Falta CONFIRMO_STAGING=si-es-staging (confirmación explícita de que el destino es staging).')
}

/** Comprueba que dos conjuntos de valores secretos no se reutilizan entre entornos (compara por huella, sin mostrar nada). */
export async function huella(valor) {
  const datos = new TextEncoder().encode(valor)
  const h = await crypto.subtle.digest('SHA-256', datos)
  return Array.from(new Uint8Array(h)).map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 12)
}

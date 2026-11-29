// Resuelve contra QUÉ proyecto se ejecuta la auditoría de aislamiento. Fail-closed:
//  · local  (por defecto): solo Supabase local; las claves salen de `supabase status`; SQL por el contenedor Docker. Comportamiento histórico, sin cambios.
//  · staging (--destino=staging): URL y claves SOLO de variables de entorno del proceso (nunca de archivos), referencia en lista blanca, jamás la de
//    producción, y confirmación explícita CONFIRMO_STAGING=si-es-staging. El SQL va por `psql` con STAGING_DB_URL (variable del proceso).
// Este módulo no abre conexiones: recibe las funciones que ejecutan comandos para poder probarse sin red.
import { ErrorDeGuardia, exigirConfirmacion, exigirStaging } from '../staging/lib/guardia.mjs'

export const VARIABLES_STAGING = ['STAGING_API_URL', 'STAGING_ANON_KEY', 'STAGING_SERVICE_KEY', 'STAGING_DB_URL', 'STAGING_REF']

export function elegirDestino(argv) {
  const d = argv.find((a) => a.startsWith('--destino='))?.slice('--destino='.length) ?? 'local'
  if (d !== 'local' && d !== 'staging') throw new ErrorDeGuardia(`Destino «${d}» no válido: use local o staging.`)
  return d
}

/**
 * @param {'local'|'staging'} destino
 * @param {Record<string, string|undefined>} env  variables del proceso
 * @param {{ estadoLocal: () => Record<string,string>, psqlLocal: (consulta: string) => string, psqlRemoto: (urlBd: string, consulta: string) => string }} io
 * @param {{ sinClaveDeServicio?: boolean }} opciones  Para pasos de SOLO LECTURA (P0): no se exige ni se maneja la clave privilegiada (mínimo privilegio).
 */
export function resolverDestino(destino, env, io, { sinClaveDeServicio = false } = {}) {
  if (destino === 'staging') {
    const faltan = VARIABLES_STAGING.filter((v) => !env[v] && !(sinClaveDeServicio && v === 'STAGING_SERVICE_KEY'))
    if (faltan.length) throw new ErrorDeGuardia(`Faltan variables del proceso para staging: ${faltan.join(', ')}.`)
    const referencias = env.STAGING_REF.split(',').map((x) => x.trim()).filter(Boolean)
    const ref = exigirStaging(env.STAGING_API_URL, { referenciasAutorizadas: referencias })
    exigirConfirmacion(env)
    // La cadena de conexión debe pertenecer al mismo proyecto: cualquier otra referencia (o producción) se rechaza.
    const bd = env.STAGING_DB_URL
    if (!bd.includes(ref)) throw new ErrorDeGuardia('STAGING_DB_URL no corresponde al proyecto de STAGING_API_URL.')
    return {
      destino, base: env.STAGING_API_URL.replace(/\/$/, ''), anon: env.STAGING_ANON_KEY, servicio: sinClaveDeServicio ? undefined : env.STAGING_SERVICE_KEY, ref,
      sql: (consulta) => io.psqlRemoto(bd, consulta), salida: (marca) => `qa/staging/aislamiento-${marca}.json`, hospedado: true,
    }
  }
  const e = io.estadoLocal()
  if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(e.API_URL ?? '')) throw new ErrorDeGuardia(`Solo se ejecuta contra Supabase local (API_URL=${e.API_URL}).`)
  return { destino, base: e.API_URL, anon: e.ANON_KEY, servicio: e.SERVICE_ROLE_KEY, ref: null, sql: io.psqlLocal, salida: () => 'qa/aislamiento-gate1.json', hospedado: false }
}

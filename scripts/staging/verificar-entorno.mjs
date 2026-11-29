// Verifica, SIN conexión de red, que un archivo de entorno de staging es seguro y no reutiliza nada de producción ni de desarrollo.
// Uso: node scripts/staging/verificar-entorno.mjs <archivo-de-entorno>      (por ejemplo: .env.staging, que NO se versiona)
// Salida: solo ✔/✘ por regla; nunca imprime valores de secretos (solo huellas cortas cuando hace falta explicar un choque).
import { readFileSync, existsSync } from 'node:fs'
import { ErrorDeGuardia, REF_PRODUCCION, exigirStaging, huella, referenciaDeUrl } from './lib/guardia.mjs'

const ruta = process.argv[2]
if (!ruta || !existsSync(ruta)) { console.error('Uso: node scripts/staging/verificar-entorno.mjs <archivo-de-entorno>'); process.exit(2) }

function leer(r) {
  const out = {}
  for (const l of readFileSync(r, 'utf8').split(/\r?\n/)) {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/.exec(l)
    if (m) out[m[1]] = m[2].replace(/^['"]|['"]$/g, '')
  }
  return out
}
const e = leer(ruta)
const fallos = []
const regla = (nombre, ok, detalle = '') => { console.log(`${ok ? '✔' : '✘'} ${nombre}${detalle ? ` — ${detalle}` : ''}`); if (!ok) fallos.push(nombre) }

const REQUERIDAS = ['VITE_APP_ENV', 'VITE_SUPABASE_URL', 'VITE_SUPABASE_ANON_KEY', 'STAGING_REF']
for (const k of REQUERIDAS) regla(`define ${k}`, Boolean(e[k]))
regla('VITE_APP_ENV es «staging»', e.VITE_APP_ENV === 'staging', `valor: ${e.VITE_APP_ENV ?? '(vacío)'}`)

try {
  const ref = exigirStaging(e.VITE_SUPABASE_URL ?? '', { referenciasAutorizadas: (e.STAGING_REF ?? '').split(',').map((x) => x.trim()).filter(Boolean) })
  regla('la URL es de un proyecto de staging autorizado y distinto de producción', true, `ref ${ref}`)
} catch (err) {
  regla('la URL es de un proyecto de staging autorizado y distinto de producción', false, err instanceof ErrorDeGuardia ? err.message : String(err))
}
regla('VITE_EXPECTED_SUPABASE_REF coincide con la referencia de la URL (la app se niega a arrancar si no)', Boolean(e.VITE_EXPECTED_SUPABASE_REF) && e.VITE_EXPECTED_SUPABASE_REF === referenciaDeUrl(e.VITE_SUPABASE_URL ?? '') && e.VITE_EXPECTED_SUPABASE_REF !== REF_PRODUCCION)
regla('la clave pública no es una clave privilegiada (sb_secret_… o JWT con rol service_role)', !/^sb_secret_/.test(e.VITE_SUPABASE_ANON_KEY ?? '') && !(() => { try { return JSON.parse(Buffer.from((e.VITE_SUPABASE_ANON_KEY ?? '').split('.')[1] ?? '', 'base64url').toString()).role === 'service_role' } catch { return false } })())
regla('STAGING_REF no contiene la referencia de producción', !(e.STAGING_REF ?? '').split(',').map((x) => x.trim()).includes(REF_PRODUCCION))
regla('la URL no contiene la referencia de producción en ningún punto', !(e.VITE_SUPABASE_URL ?? '').includes(REF_PRODUCCION))

// Secretos que NUNCA deben estar en el archivo del front (variables VITE_* se publican en el navegador)
const SECRETOS_EN_FRONT = Object.keys(e).filter((k) => k.startsWith('VITE_') && /SERVICE|SECRET|PRIVATE|PASSWORD|SMTP/i.test(k))
regla('ninguna variable VITE_* contiene secretos (se publican en el navegador)', SECRETOS_EN_FRONT.length === 0, SECRETOS_EN_FRONT.join(', '))
regla('VITE_OAUTH_PROVIDERS está vacío mientras no se autorice cada proveedor', (e.VITE_OAUTH_PROVIDERS ?? '') === '' || e.AUTORIZADO_OAUTH_STAGING === 'si', `valor: «${e.VITE_OAUTH_PROVIDERS ?? ''}»`)

// Reutilización de claves entre entornos: se compara contra el .env.local de desarrollo y el archivo opcional de producción (solo huellas)
const otros = [['desarrollo (.env.local)', '.env.local'], ['producción (archivo indicado en COMPARAR_CON_PRODUCCION)', process.env.COMPARAR_CON_PRODUCCION]]
for (const [nombre, r] of otros) {
  if (!r || !existsSync(r)) { console.log(`• sin archivo de ${nombre}: no se compara`); continue }
  const o = leer(r)
  for (const k of ['VITE_SUPABASE_ANON_KEY', 'VITE_SUPABASE_URL']) {
    if (e[k] && o[k] && (await huella(e[k])) === (await huella(o[k]))) regla(`${k} no se reutiliza de ${nombre}`, false, `huella ${await huella(e[k])}`)
    else if (e[k] && o[k]) regla(`${k} no se reutiliza de ${nombre}`, true)
  }
}
const refLocalProd = referenciaDeUrl(e.VITE_SUPABASE_URL ?? '')
regla('referencia de staging bien formada', Boolean(refLocalProd))

console.log(fallos.length ? `\n✘ ${fallos.length} regla(s) incumplida(s): NO usar este entorno.` : '\n✔ El archivo de entorno de staging cumple las reglas de separación.')
process.exit(fallos.length ? 1 : 0)

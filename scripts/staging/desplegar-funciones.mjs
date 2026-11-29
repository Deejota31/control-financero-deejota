// Despliega las Edge Functions en deejota-staging y hace pruebas de humo. Se ejecuta con con-credenciales.ps1 (token limitado a staging).
// La CLI corre desde un directorio temporal (no hereda el enlace del repositorio a producción) y con --project-ref explícito.
// Verificación JWT en la puerta: desactivada (--no-verify-jwt) porque las claves nuevas (sb_…) no son JWT; CADA función comprueba por sí misma
// la sesión contra Auth (validate-upload, exchange-rate, delete-account) o el privilegio de servicio en la base (purge-uploads). Las pruebas de humo lo verifican.
import { spawnSync } from 'node:child_process'
import { cpSync, copyFileSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { resolverObjetivo, REF_STAGING } from './lib/objetivo.mjs'
import { entornoSinTokens } from './lib/solo-lectura.mjs'
import { ErrorDeGuardia } from './lib/guardia.mjs'

let O
try { O = resolverObjetivo([]) } catch (e) { if (e instanceof ErrorDeGuardia) { console.error(`✘ DENEGADO: ${e.message}`); process.exit(2) } throw e }
const token = process.env.SUPABASE_ACCESS_TOKEN ?? ''
if (!token.startsWith('sbp_fc')) { console.error('✘ DENEGADO: se exige un token de alcance limitado (sbp_fc…).'); process.exit(2) }

const FUNCIONES = ['exchange-rate', 'validate-upload', 'purge-uploads', 'delete-account']
const soloPruebas = process.argv.includes('--solo-pruebas')
let fallos = 0
const marca = (ok, texto) => { if (!ok) fallos++; console.log(`${ok ? '✔' : '✘'} ${texto}`) }

if (!soloPruebas) {
  const d = mkdtempSync(join(tmpdir(), 'deejota-funciones-'))
  try {
    mkdirSync(join(d, 'supabase'), { recursive: true })
    copyFileSync('supabase/config.toml', join(d, 'supabase', 'config.toml'))
    cpSync('supabase/functions', join(d, 'supabase', 'functions'), { recursive: true })
    for (const f of FUNCIONES) {
      const env = { ...entornoSinTokens(process.env), SUPABASE_ACCESS_TOKEN: token }
      delete env.STAGING_DB_URL; delete env.STAGING_ANON_KEY
      const r = spawnSync(process.execPath, ['node_modules/supabase/dist/supabase.js', 'functions', 'deploy', f, '--project-ref', REF_STAGING, '--workdir', d, '--use-api', '--no-verify-jwt'], { encoding: 'utf8', env, timeout: 300000 })
      marca(r.status === 0, `despliegue de ${f}${r.status === 0 ? '' : `: ${O.sanear(`${r.stdout}\n${r.stderr}`).split('\n').filter((l) => /error|denied|forbidden|40[13]/i.test(l)).slice(0, 3).join(' | ').slice(0, 400)}`}`)
    }
  } finally { rmSync(d, { recursive: true, force: true }) }
}
if (fallos) process.exit(1)

const lista = await (await fetch(`https://api.supabase.com/v1/projects/${REF_STAGING}/functions`, { headers: { Authorization: `Bearer ${token}` } })).json()
marca(Array.isArray(lista) && FUNCIONES.every((f) => lista.some((x) => x.slug === f && x.status === 'ACTIVE')), `funciones activas: ${Array.isArray(lista) ? lista.map((x) => `${x.slug} v${x.version}`).join(', ') : 'no legible'}`)

const llamar = async (f, { metodo = 'POST', cabeceras = {}, cuerpo } = {}) => {
  const r = await fetch(`${O.base}/functions/v1/${f}`, { method: metodo, headers: { 'Content-Type': 'application/json', ...cabeceras }, body: metodo === 'GET' ? undefined : JSON.stringify(cuerpo ?? {}), signal: AbortSignal.timeout(60000) })
  return { estado: r.status, texto: (await r.text()).slice(0, 200) }
}
const humo = async (nombre, esperado, f, o) => { const r = await llamar(f, o); marca(r.estado === esperado, `${nombre} → ${r.estado} (esperado ${esperado})${r.estado === esperado ? '' : ` ${O.sanear(r.texto)}`}`) }
const anon = { apikey: O.anon }
await humo('validate-upload sin sesión', 401, 'validate-upload', { cabeceras: anon })
await humo('validate-upload con sesión falsa', 401, 'validate-upload', { cabeceras: { ...anon, Authorization: 'Bearer no.es.valida' } })
await humo('validate-upload con GET', 405, 'validate-upload', { metodo: 'GET', cabeceras: anon })
await humo('exchange-rate sin sesión', 401, 'exchange-rate', { cabeceras: anon, cuerpo: { date: new Date().toISOString().slice(0, 10) } })
await humo('delete-account sin sesión', 401, 'delete-account', { cabeceras: anon, cuerpo: { confirmacion: 'ELIMINAR' } })
await humo('delete-account con la clave pública como sesión', 401, 'delete-account', { cabeceras: { ...anon, Authorization: `Bearer ${O.anon}` }, cuerpo: { confirmacion: 'ELIMINAR' } })
await humo('purge-uploads sin credencial', 403, 'purge-uploads', {})
await humo('purge-uploads con la clave pública', 403, 'purge-uploads', { cabeceras: { ...anon, Authorization: `Bearer ${O.anon}` } })
await humo('purge-uploads con la clave secreta', 200, 'purge-uploads', { cabeceras: { apikey: O.servicio, Authorization: `Bearer ${O.servicio}` }, cuerpo: { horas: 24, dias: 7 } })
console.log(fallos ? `\n✘ ${fallos} fallo(s).` : '\n✔ Funciones desplegadas y comprobadas.')
process.exit(fallos ? 1 : 0)

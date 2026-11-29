// Despliega las Edge Functions (después de las migraciones) y hace pruebas que NO modifican datos: solo llamadas que deben rechazarse.
// La CLI corre desde un directorio temporal con --project-ref explícito. Cada función comprueba por sí misma la sesión o el privilegio.
import { spawnSync } from 'node:child_process'
import { copyFileSync, cpSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { entornoSinTokens } from '../staging/lib/solo-lectura.mjs'
import { destino, historial, manejarErrores, migraciones, version } from './lib.mjs'

const D = destino(); manejarErrores(D)
const token = process.env.SUPABASE_ACCESS_TOKEN ?? ''
if (!D.ref || !token.startsWith('sbp_')) { console.error('✘ DENEGADO: falta el destino o el token.'); process.exit(2) }
if (historial(D).at(-1) !== version(migraciones().at(-1))) { console.error('✘ DENEGADO: primero deben estar aplicadas todas las migraciones.'); process.exit(2) }
const FUNCIONES = ['exchange-rate', 'validate-upload', 'purge-uploads', 'delete-account']
let fallos = 0
const marca = (ok, texto) => { if (!ok) fallos++; console.log(`${ok ? '✔' : '✘'} ${texto}`) }
if (!process.argv.includes('--solo-pruebas')) {
  const d = mkdtempSync(join(tmpdir(), 'deejota-funciones-'))
  try {
    mkdirSync(join(d, 'supabase'), { recursive: true })
    copyFileSync('supabase/config.toml', join(d, 'supabase', 'config.toml'))
    cpSync('supabase/functions', join(d, 'supabase', 'functions'), { recursive: true })
    for (const f of FUNCIONES) {
      const env = { ...entornoSinTokens(process.env), SUPABASE_ACCESS_TOKEN: token }
      delete env.DESTINO_DB_URL; delete env.DESTINO_SECRETA
      const r = spawnSync(process.execPath, ['node_modules/supabase/dist/supabase.js', 'functions', 'deploy', f, '--project-ref', D.ref, '--workdir', d, '--use-api', '--no-verify-jwt'], { encoding: 'utf8', env, timeout: 300000 })
      marca(r.status === 0, `despliegue de ${f}${r.status === 0 ? '' : `: ${D.sanear(`${r.stdout}\n${r.stderr}`).split('\n').filter((l) => /error|denied|forbidden|40[13]/i.test(l)).slice(0, 3).join(' | ').slice(0, 400)}`}`)
      if (r.status !== 0) process.exit(1)
    }
  } finally { rmSync(d, { recursive: true, force: true }) }
}
const lista = await (await fetch(`https://api.supabase.com/v1/projects/${D.ref}/functions`, { headers: { Authorization: `Bearer ${token}` } })).json()
marca(Array.isArray(lista) && FUNCIONES.every((f) => lista.some((x) => x.slug === f && x.status === 'ACTIVE')), `funciones: ${Array.isArray(lista) ? lista.map((x) => `${x.slug} v${x.version} ${x.status}`).join(', ') : 'no legible'}`)
const humo = async (nombre, esperado, f, cabeceras = {}) => {
  const r = await fetch(`${D.base}/functions/v1/${f}`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...cabeceras }, body: '{}', signal: AbortSignal.timeout(60000) })
  marca(r.status === esperado, `${nombre} → ${r.status} (esperado ${esperado})`)
}
const anon = { apikey: D.publica }
for (const f of ['validate-upload', 'exchange-rate', 'delete-account']) {
  await humo(`${f} sin sesión`, 401, f, anon)
  await humo(`${f} con la clave pública como sesión`, 401, f, { ...anon, Authorization: `Bearer ${D.publica}` })
}
await humo('purge-uploads sin credencial', 403, 'purge-uploads')
await humo('purge-uploads con la clave pública', 403, 'purge-uploads', { ...anon, Authorization: `Bearer ${D.publica}` })
const auth = await (await fetch(`https://api.supabase.com/v1/projects/${D.ref}/config/auth`, { headers: { Authorization: `Bearer ${token}` } })).json()
console.log(`ℹ Auth: registro cerrado=${auth.disable_signup} · Google=${auth.external_google_enabled} · Facebook=${auth.external_facebook_enabled} · anónimos=${auth.external_anonymous_users_enabled} · gancho=${auth.hook_before_user_created_enabled}`)
marca(auth.disable_signup === true && !auth.external_google_enabled && !auth.external_facebook_enabled && !auth.external_anonymous_users_enabled, 'registro público, Google, Facebook y acceso anónimo cerrados')
console.log(fallos ? `\n✘ ${fallos} fallo(s).` : '\n✔ Funciones desplegadas y comprobadas.')
process.exit(fallos ? 1 : 0)

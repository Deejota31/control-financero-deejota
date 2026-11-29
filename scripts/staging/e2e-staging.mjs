// Lanza el recorrido de navegador contra staging: crea dos cuentas ficticias, compila la app con las variables PÚBLICAS de staging,
// ejecuta Playwright y elimina las cuentas y sus archivos. El navegador y Playwright no reciben la clave secreta ni la cadena de la base.
import { spawnSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { resolverObjetivo, REF_STAGING } from './lib/objetivo.mjs'
import { entornoSinTokens } from './lib/solo-lectura.mjs'
import { ErrorDeGuardia } from './lib/guardia.mjs'

let O
try { O = resolverObjetivo([]) } catch (e) { if (e instanceof ErrorDeGuardia) { console.error(`✘ DENEGADO: ${e.message}`); process.exit(2) } throw e }
const adm = { apikey: O.servicio, Authorization: `Bearer ${O.servicio}`, 'Content-Type': 'application/json' }
const sufijo = Date.now().toString(36), clave = `E2e-${randomBytes(9).toString('base64url')}-1aA`
const correos = { a: `e2es-a-${sufijo}@example.test`, b: `e2es-b-${sufijo}@example.test` }
const ids = []
let codigo = 1
// La eliminación de cuenta se habilita SOLO mientras dura el recorrido (cuentas ficticias) y se restaura al terminar.
const habilitadaAntes = O.leer('select eliminacion_habilitada from public.ajustes_privacidad') === 't'
try {
  O.escribir('update public.ajustes_privacidad set eliminacion_habilitada = true')
  for (const correo of Object.values(correos)) {
    const r = await fetch(`${O.base}/auth/v1/admin/users`, { method: 'POST', headers: adm, body: JSON.stringify({ email: correo, password: clave, email_confirm: true }) })
    if (!r.ok) throw new Error(`no se pudo crear la cuenta de prueba (${r.status})`)
    ids.push((await r.json()).id)
  }
  const env = entornoSinTokens(process.env)
  delete env.STAGING_DB_URL; delete env.STAGING_ANON_KEY
  Object.assign(env, { VITE_APP_ENV: 'staging', VITE_SUPABASE_URL: O.base, VITE_SUPABASE_ANON_KEY: O.anon, VITE_EXPECTED_SUPABASE_REF: REF_STAGING, VITE_OAUTH_PROVIDERS: '', E2ES_A_EMAIL: correos.a, E2ES_B_EMAIL: correos.b, E2ES_PASSWORD: clave })
  const r = spawnSync(process.execPath, ['node_modules/@playwright/test/cli.js', 'test', '-c', 'playwright.staging.config.ts', '--reporter=list', ...process.argv.slice(2)], { stdio: 'inherit', env })
  codigo = r.status ?? 1
} finally {
  O.escribir(`update public.ajustes_privacidad set eliminacion_habilitada = ${habilitadaAntes}`)
  console.log(`Eliminación de cuenta en staging: ${O.leer('select eliminacion_habilitada from public.ajustes_privacidad') === 't' ? 'habilitada' : 'deshabilitada'}`)
  for (const id of ids) {
    const hogar = O.leer(`select coalesce((select household_id::text from public.profiles where user_id = '${id}'), '')`)
    for (const [bucket, prefijo] of [['avatares', id], ['comprobantes', hogar]]) {
      if (!prefijo) continue
      const nombres = O.leer(`select coalesce(string_agg(name, chr(10)), '') from storage.objects where bucket_id = '${bucket}' and name like '${prefijo}/%'`).split('\n').filter(Boolean)
      for (const n of nombres) await fetch(`${O.base}/storage/v1/object/${bucket}/${n.split('/').map(encodeURIComponent).join('/')}`, { method: 'DELETE', headers: { apikey: O.servicio, Authorization: `Bearer ${O.servicio}` } })
    }
    await fetch(`${O.base}/auth/v1/admin/users/${id}`, { method: 'DELETE', headers: adm })
  }
  console.log(`Limpieza: cuentas de prueba restantes = ${O.leer(`select count(*) from auth.users where email like 'e2es-%-${sufijo}@example.test'`)}`)
}
process.exit(codigo)

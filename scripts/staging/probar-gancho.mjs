// Comprueba con peticiones REALES a Auth que el gancho «Before User Created» está activo en staging y decide. Solo staging.
// Para distinguir «el gancho se ejecuta» de «otra cosa lo rechazó», durante la prueba la función rechaza ADEMÁS los correos «gancho-prueba-…» con
// una marca aleatoria; al terminar se restaura su definición original y se verifica que es idéntica. Uso: con-credenciales.ps1 probar-gancho
import { randomBytes } from 'node:crypto'
import { resolverObjetivo, REF_STAGING } from './lib/objetivo.mjs'
import { psqlRemotoPorEntrada } from '../lib/io-destino.mjs'
import { ErrorDeGuardia } from './lib/guardia.mjs'

let O
try { O = resolverObjetivo([]) } catch (e) { if (e instanceof ErrorDeGuardia) { console.error(`✘ DENEGADO: ${e.message}`); process.exit(2) } throw e }
const token = process.env.SUPABASE_ACCESS_TOKEN ?? ''
if (!token.startsWith('sbp_fc')) { console.error('✘ DENEGADO: se exige un token de alcance limitado.'); process.exit(2) }
let fallos = 0
const marca = (ok, texto) => { if (!ok) fallos++; console.log(`${ok ? '✔' : '✘'} ${texto}`) }

const rc = await fetch(`https://api.supabase.com/v1/projects/${REF_STAGING}/config/auth`, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(30000) })
const cfg = await rc.json().catch(() => ({}))
if (!rc.ok) { console.error(`✘ no se pudo leer la configuración de Auth (${rc.status})`); process.exit(1) }
console.log(`ℹ gancho activo: ${cfg.hook_before_user_created_enabled} · destino: ${cfg.hook_before_user_created_uri || '(ninguno)'} · registro público cerrado: ${cfg.disable_signup} · Google: ${cfg.external_google_enabled} · Facebook: ${cfg.external_facebook_enabled}`)
marca(cfg.disable_signup === true && !cfg.external_google_enabled && !cfg.external_facebook_enabled, 'registro público cerrado y proveedores sociales apagados')
const activo = cfg.hook_before_user_created_enabled === true && cfg.hook_before_user_created_uri === 'pg-functions://postgres/public/hook_before_user_created'
marca(activo, 'el gancho «Before User Created» está activado y apunta a public.hook_before_user_created')
if (!activo) { console.log('\n✘ PENDIENTE: actívalo en el panel (Authentication → Auth Hooks → Before User Created → Postgres) y repite.'); process.exit(1) }

const adm = { apikey: O.servicio, Authorization: `Bearer ${O.servicio}`, 'Content-Type': 'application/json' }
const definicion = () => O.leer("select pg_get_functiondef('public.hook_before_user_created(jsonb)'::regprocedure)")
const huella = () => O.leer("select md5(pg_get_functiondef(oid) || coalesce(proacl::text, '')) from pg_proc where oid = 'public.hook_before_user_created(jsonb)'::regprocedure")
const original = definicion(), antes = huella()
const nonce = randomBytes(6).toString('hex'), sello = Date.now().toString(36)
const correos = []
const pedir = async (ruta, cuerpo, cabeceras = adm) => { const r = await fetch(`${O.base}${ruta}`, { method: 'POST', headers: cabeceras, body: JSON.stringify(cuerpo), signal: AbortSignal.timeout(30000) }); return { estado: r.status, texto: await r.text() } }
const existe = (correo) => O.leer(`select count(*) from auth.users where email = '${correo}'`) !== '0'
const VIAS = [
  ['registro público', (email) => pedir('/auth/v1/signup', { email, password: `G-${nonce}-aA1x` }, { apikey: O.anon, 'Content-Type': 'application/json' })],
  ['invitación por enlace (administración)', (email) => pedir('/auth/v1/admin/generate_link', { type: 'invite', email })],
  ['alta directa (administración)', (email) => pedir('/auth/v1/admin/users', { email, password: `G-${nonce}-aA1x`, email_confirm: true })],
]
try {
  const trampa = original.replace(/\bbegin\b/i, () => `begin\n  if coalesce(event #>> '{user,email}', '') like 'gancho-prueba-%@example.test' then return jsonb_build_object('error', jsonb_build_object('http_code', 400, 'message', 'GANCHO-${nonce}')); end if;`)
  if (trampa === original) throw new Error('no se pudo preparar la función de prueba')
  psqlRemotoPorEntrada(O.urlSql, `${trampa};`)
  let interceptadas = 0
  for (const [i, [via, llamar]] of VIAS.entries()) {
    const correo = `gancho-prueba-${i}-${sello}@example.test`
    correos.push(correo)
    const r = await llamar(correo)
    const porGancho = r.texto.includes(`GANCHO-${nonce}`)
    if (porGancho) interceptadas++
    console.log(`ℹ ${via}: HTTP ${r.estado} · ${porGancho ? 'rechazada por el gancho' : 'el gancho no intervino'} · cuenta creada: ${existe(correo) ? 'sí' : 'no'}`)
    if (porGancho) marca(r.estado >= 400 && !existe(correo), `${via}: el rechazo del gancho impide crear la cuenta`)
    if (via === 'registro público') marca(r.estado >= 400 && !existe(correo), 'el registro público no crea cuentas')
  }
  marca(interceptadas > 0, `el gancho se ejecuta en peticiones reales a Auth (${interceptadas} vía(s))`)
  const permitido = `gancho-permitido-${sello}@example.test`
  correos.push(permitido)
  const r = await VIAS[1][1](permitido)
  marca(r.estado < 300 && existe(permitido), `una cuenta de correo normal pasa el gancho (HTTP ${r.estado})`)
} finally {
  psqlRemotoPorEntrada(O.urlSql, `${original};`)
  marca(huella() === antes && !definicion().includes(nonce), 'función restaurada: definición y permisos idénticos a los originales')
  for (const c of correos) {
    const id = O.leer(`select coalesce((select id::text from auth.users where email = '${c}'), '')`)
    if (id) await fetch(`${O.base}/auth/v1/admin/users/${id}`, { method: 'DELETE', headers: adm })
  }
  marca(O.leer("select count(*) from auth.users where email like 'gancho-%@example.test'") === '0', 'sin cuentas de prueba restantes')
}
console.log(fallos ? `\n✘ ${fallos} fallo(s).` : '\n✔ Gancho verificado.')
process.exit(fallos ? 1 : 0)

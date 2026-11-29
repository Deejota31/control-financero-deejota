// Comprueba (SOLO LECTURA) que las credenciales guardadas son de staging, funcionan y no alcanzan producción. No imprime ningún valor.
import { resolverObjetivo, REF_STAGING } from './lib/objetivo.mjs'
import { REF_PRODUCCION } from './lib/guardia.mjs'

const O = resolverObjetivo([])
let fallos = 0
const marca = (ok, texto) => { if (!ok) fallos++; console.log(`${ok ? '✔' : '✘'} ${texto}`) }
const pedir = async (url, headers) => { try { const r = await fetch(url, { headers, signal: AbortSignal.timeout(20000) }); return { estado: r.status, json: await r.json().catch(() => null) } } catch (e) { return { estado: 0, json: null, error: e.message } } }

try { marca(O.leer('select 1') === '1', 'conexión a la base de datos de staging') } catch (e) { marca(false, `conexión a la base: ${O.sanear(e.message)}`) }
const a = await pedir(`${O.base}/auth/v1/settings`, { apikey: O.anon })
marca(a.estado === 200 && a.json?.disable_signup === true, `clave pública válida y registro cerrado (estado ${a.estado})`)
const s = await pedir(`${O.base}/auth/v1/admin/users?per_page=1`, { apikey: O.servicio, Authorization: `Bearer ${O.servicio}` })
marca(s.estado === 200, `clave secreta válida para la administración de usuarios de staging (estado ${s.estado})`)

const token = process.env.SUPABASE_ACCESS_TOKEN ?? ''
marca(token.startsWith('sbp_fc'), 'el token de administración es de alcance limitado (sbp_fc…)')
const api = { Authorization: `Bearer ${token}` }
// Nunca se consulta el proyecto de producción: se mira qué proyectos ALCANZA el token.
const p = await pedir('https://api.supabase.com/v1/projects', api)
if (p.estado === 200 && Array.isArray(p.json)) {
  const refs = p.json.map((x) => x.ref ?? x.id)
  marca(!refs.includes(REF_PRODUCCION), 'el token NO alcanza producción')
  marca(refs.every((r) => r === REF_STAGING), `el token solo alcanza staging (proyectos visibles: ${refs.length})`)
} else console.log(`ℹ el token no permite listar proyectos (estado ${p.estado}); se comprueba solo el acceso a staging`)
const f = await pedir(`https://api.supabase.com/v1/projects/${REF_STAGING}/functions`, api)
marca(f.estado === 200, `el token puede gestionar funciones de staging (estado ${f.estado})`)
const c = await pedir(`https://api.supabase.com/v1/projects/${REF_STAGING}/config/auth`, api)
console.log(`${c.estado === 200 ? '✔' : 'ℹ'} configuración de Auth por API: ${c.estado === 200 ? 'disponible' : `no disponible (estado ${c.estado}); el gancho se configurará a mano`}`)
console.log(fallos ? `\n✘ ${fallos} comprobación(es) fallaron.` : '\n✔ Credenciales correctas y limitadas a staging. Ya puedes avisar a Claude.')
process.exit(fallos ? 1 : 0)

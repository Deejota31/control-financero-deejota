// Prueba de SEGURIDAD de la caché de Storage alojado (solo staging; usuarios y archivos ficticios que se eliminan al terminar).
// Para varios archivos ELIMINADOS y varios en CUARENTENA, con la copia ya en caché, comprueba:
//   1) de inmediato: otra sesión de la misma persona, otra persona y alguien sin sesión no los obtienen, y no se puede firmar un enlace nuevo;
//   2) a partir del plazo máximo (90 s): tampoco la sesión que ya los había descargado ni sus enlaces firmados anteriores, y así se mantiene
//      durante todo el periodo de observación (varias lecturas por ronda, porque responden distintos servidores de la CDN);
//   3) un archivo no afectado sigue disponible (la prueba no pasa porque «todo falle»), y el archivo en cuarentena conserva sus bytes.
// Uso: con-credenciales.ps1 probar-cache [--observar=300]
import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { resolverObjetivo } from './lib/objetivo.mjs'
import { ErrorDeGuardia } from './lib/guardia.mjs'

let O
try { O = resolverObjetivo([]) } catch (e) { if (e instanceof ErrorDeGuardia) { console.error(`✘ DENEGADO: ${e.message}`); process.exit(2) } throw e }
const PLAZO = 90, CUANTOS = 3
const OBSERVAR = Math.max(PLAZO + 60, Number(process.argv.find((a) => a.startsWith('--observar='))?.slice(11) ?? 300))
const adm = { apikey: O.servicio, Authorization: `Bearer ${O.servicio}` }
const json = { 'Content-Type': 'application/json' }
const clave = `C-${randomBytes(9).toString('base64url')}-1aA`
const espera = (ms) => new Promise((r) => setTimeout(r, ms))
const md5 = (b) => createHash('md5').update(b).digest('hex')
let fallos = 0
const marca = (ok, texto) => { if (!ok) fallos++; console.log(`${ok ? '✔' : '✘'} ${texto}`) }
const ids = [], rutas = []

async function alta(nombre) {
  const correo = `cache-${nombre}-${Date.now().toString(36)}@example.test`
  const r = await fetch(`${O.base}/auth/v1/admin/users`, { method: 'POST', headers: { ...adm, ...json }, body: JSON.stringify({ email: correo, password: clave, email_confirm: true }) })
  if (!r.ok) throw new Error(`no se pudo crear la cuenta de prueba (${r.status})`)
  const id = (await r.json()).id
  ids.push(id)
  const sesion = async () => {
    const t = await (await fetch(`${O.base}/auth/v1/token?grant_type=password`, { method: 'POST', headers: { apikey: O.anon, ...json }, body: JSON.stringify({ email: correo, password: clave }) })).json()
    return { apikey: O.anon, Authorization: `Bearer ${t.access_token}` }
  }
  return { id, sesion, hid: O.leer(`select household_id from public.profiles where user_id = '${id}'`) }
}
const leer = async (url, h) => { const r = await fetch(url, { headers: h }); return { estado: r.status, cache: r.headers.get('cf-cache-status') ?? '-', bytes: Buffer.from(await r.arrayBuffer()) } }

try {
  const A = await alta('a'), B = await alta('b')
  const s1 = await A.sesion(), b = await B.sesion()
  await espera(1500)
  const s2 = await A.sesion() // misma persona, sesión que no descarga nada antes del cambio
  const casos = []
  for (const tipo of [...Array(CUANTOS).fill('eliminado'), ...Array(CUANTOS).fill('cuarentena'), 'control']) {
    const ruta = `${A.hid}/${randomUUID()}/${Date.now()}.pdf`
    const valido = tipo !== 'cuarentena'
    const bytes = Buffer.from(valido ? `%PDF-1.4\n1 0 obj<<>>endobj\n%%EOF\n% ${randomUUID()}\n` : `<html>no es un pdf ${randomUUID()}</html>`)
    rutas.push(ruta)
    const s = await fetch(`${O.base}/storage/v1/object/comprobantes/${ruta}`, { method: 'POST', headers: { ...s1, 'Content-Type': 'application/pdf' }, body: bytes })
    if (!s.ok) throw new Error(`no se pudo subir (${s.status})`)
    if (valido) {
      const v = await fetch(`${O.base}/functions/v1/validate-upload`, { method: 'POST', headers: { ...s1, ...json }, body: JSON.stringify({ bucket: 'comprobantes', path: ruta }) })
      if (!v.ok) throw new Error(`no se pudo validar (${v.status})`)
    } else {
      // Comprobante histórico (anterior a la validación): legible hasta que la validación lo rechaza.
      O.escribir(`insert into public.legacy_receipts (object_id, path, object_version, etag, size_bytes, household_id) select o.id, o.name, coalesce(o.version,''), coalesce(o.metadata->>'eTag',''), (o.metadata->>'size')::bigint, '${A.hid}' from storage.objects o where o.bucket_id='comprobantes' and o.name='${ruta}'`)
    }
    const firma = (await (await fetch(`${O.base}/storage/v1/object/sign/comprobantes/${ruta}`, { method: 'POST', headers: { ...s1, ...json }, body: '{"expiresIn":3600}' })).json()).signedURL
    const c = { tipo, ruta, bytes, directa: `${O.base}/storage/v1/object/authenticated/comprobantes/${ruta}`, simple: `${O.base}/storage/v1/object/comprobantes/${ruta}`, firmada: `${O.base}/storage/v1${firma}` }
    let enCache = false
    for (let i = 0; i < 4; i++) for (const [u, h] of [[c.directa, s1], [c.simple, s1], [c.firmada, {}]]) { const r = await leer(u, h); if (r.estado !== 200) throw new Error(`la lectura previa falló (${r.estado})`); if (r.cache === 'HIT') enCache = true }
    c.enCache = enCache
    casos.push(c)
  }
  marca(casos.every((c) => c.enCache), 'antes del cambio, todos los archivos se leen y quedan en caché')

  for (const c of casos) {
    if (c.tipo === 'eliminado') marca((await fetch(c.simple, { method: 'DELETE', headers: s1 })).ok, 'borrado por su dueño')
    if (c.tipo === 'cuarentena') {
      const v = await fetch(`${O.base}/functions/v1/validate-upload`, { method: 'POST', headers: { ...s1, ...json }, body: JSON.stringify({ bucket: 'comprobantes', path: c.ruta }) })
      marca(v.status === 422, `validación rechaza el histórico inválido (${v.status})`)
    }
  }
  const t0 = Date.now()
  const afectados = casos.filter((c) => c.tipo !== 'control')
  const ajenos = []
  let firmas = 0
  for (const c of afectados) {
    for (const [quien, h] of [['otra sesión', s2], ['otra persona', b], ['sin sesión', { apikey: O.anon }]]) for (const u of [c.directa, c.simple]) { const r = await leer(u, h); if (r.estado < 400) ajenos.push(`${c.tipo}/${quien}`) }
    if ((await fetch(`${O.base}/storage/v1/object/sign/comprobantes/${c.ruta}`, { method: 'POST', headers: { ...s1, ...json }, body: '{"expiresIn":60}' })).ok) firmas++
  }
  marca(ajenos.length === 0, `de inmediato, ninguna otra sesión, persona ni visitante los obtiene${ajenos.length ? ` (obtuvieron: ${ajenos.join(', ')})` : ''}`)
  marca(firmas === 0, 'de inmediato, no se puede firmar un enlace nuevo')

  const rondas = []
  for (let objetivo = 10; objetivo <= OBSERVAR; objetivo += objetivo < PLAZO ? 10 : 30) {
    await espera(Math.max(0, objetivo * 1000 - (Date.now() - t0)))
    const segundo = Math.round((Date.now() - t0) / 1000)
    const servidos = { eliminado: 0, cuarentena: 0 }
    for (const c of afectados) for (let i = 0; i < 3; i++) for (const [u, h] of [[c.directa, s1], [c.simple, s1], [c.firmada, {}]]) if ((await leer(u, h)).estado < 400) servidos[c.tipo]++
    rondas.push({ segundo, ...servidos })
    console.log(`ℹ t=${segundo}s lecturas servidas a la sesión que ya los tenía: eliminados ${servidos.eliminado}, cuarentena ${servidos.cuarentena}`)
  }
  const ultima = (t) => Math.max(0, ...rondas.filter((r) => r[t] > 0).map((r) => r.segundo))
  for (const t of ['eliminado', 'cuarentena']) marca(!rondas.some((r) => r.segundo >= PLAZO && r[t] > 0), `${t}: ninguna lectura desde los ${PLAZO} s (última vez servido a los ${ultima(t)} s; observado ${rondas.at(-1).segundo} s)`)
  const control = casos.find((c) => c.tipo === 'control')
  const fin = await leer(`${control.directa}?cacheNonce=${randomUUID()}`, s1)
  marca(fin.estado === 200 && md5(fin.bytes) === md5(control.bytes), 'el archivo no afectado sigue disponible para su dueño')
  for (const c of casos.filter((x) => x.tipo === 'cuarentena')) {
    const q = await leer(`${O.base}/storage/v1/object/comprobantes/${c.ruta}.cuarentena?cacheNonce=${randomUUID()}`, adm)
    marca(q.estado === 200 && md5(q.bytes) === md5(c.bytes) && (await leer(`${O.base}/storage/v1/object/authenticated/comprobantes/${c.ruta}.cuarentena`, s1)).estado >= 400, 'el archivo en cuarentena conserva sus bytes y su dueño no puede leerlo en la ruta nueva')
  }
} finally {
  for (const r of rutas) for (const x of [r, `${r}.cuarentena`]) await fetch(`${O.base}/storage/v1/object/comprobantes/${x}`, { method: 'DELETE', headers: adm })
  for (const id of ids) await fetch(`${O.base}/auth/v1/admin/users/${id}`, { method: 'DELETE', headers: adm })
  console.log(`Limpieza: cuentas de prueba restantes = ${O.leer("select count(*) from auth.users where email like 'cache-%@example.test' or email like 'sonda-%@example.test'")}`)
}
console.log(fallos ? `\n✘ ${fallos} fallo(s).` : '\n✔ Caché de Storage: superada.')
process.exit(fallos ? 1 : 0)

// Prueba adversarial del límite de validaciones por persona (validate-upload + public.registrar_intento_validacion).
// Uso: node scripts/probar-limite-validaciones.mjs [--destino=staging]   (local por defecto; staging con la guardia y CONFIRMO_STAGING)
// Crea usuarios ficticios temporales, los elimina al terminar y deja el resultado en qa/. Nunca toca datos reales.
import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
import { elegirDestino, resolverDestino } from './lib/destino-auditoria.mjs'
import { estadoLocal, psqlLocal, psqlRemoto } from './lib/io-destino.mjs'

const D = resolverDestino(elegirDestino(process.argv.slice(2)), process.env, { estadoLocal, psqlLocal, psqlRemoto })
const MAX = 60, MAX_DESCARTAR = 120
const J = { 'Content-Type': 'application/json' }
const servicio = { apikey: D.servicio, Authorization: `Bearer ${D.servicio}`, ...J }
const sufijo = Date.now().toString(36), clave = `Limite-${sufijo}-Aa1!`
const resultados = []
const comprobar = (id, descripcion, fn) => Promise.resolve().then(fn).then(() => { resultados.push({ id, descripcion, ok: true }); console.log(`✔ ${id} ${descripcion}`) }, (e) => { resultados.push({ id, descripcion, ok: false, detalle: String(e.message).split('\n')[0] }); console.log(`✘ ${id} ${descripcion} — ${String(e.message).split('\n')[0]}`) })

async function crearUsuario(nombre) {
  const correo = `limite-${nombre}-${sufijo}@example.test`
  const u = await (await fetch(`${D.base}/auth/v1/admin/users`, { method: 'POST', headers: servicio, body: JSON.stringify({ email: correo, password: clave, email_confirm: true }) })).json()
  return { id: u.id, correo, hogar: D.sql(`select household_id from public.profiles where user_id='${u.id}'`) }
}
const iniciarSesion = async (u) => (await (await fetch(`${D.base}/auth/v1/token?grant_type=password`, { method: 'POST', headers: { apikey: D.anon, ...J }, body: JSON.stringify({ email: u.correo, password: clave }) })).json()).access_token
const validar = (token, cuerpo, extra = {}) => fetch(`${D.base}/functions/v1/validate-upload`, { method: 'POST', headers: { apikey: D.anon, Authorization: `Bearer ${token}`, ...J, ...extra }, body: JSON.stringify(cuerpo) })
const intentos = (id, tipo = 'validar') => Number(D.sql(`select count(*) from public.validation_attempts where user_id='${id}' and kind='${tipo}'`))
const rpc = (p) => fetch(`${D.base}/rest/v1/rpc/registrar_intento_validacion`, { method: 'POST', headers: servicio, body: JSON.stringify(p) })
// Ejecuta las tareas con a lo sumo `n` en vuelo a la vez (en vuelo = simultáneas de verdad; el resto espera su turno).
const conLimite = async (tareas, n) => { const out = []; let i = 0; await Promise.all(Array.from({ length: n }, async () => { while (i < tareas.length) { const k = i++; out[k] = await tareas[k]() } })); return out }
const contar = (respuestas) => respuestas.reduce((a, r) => ((a[r.status] = (a[r.status] ?? 0) + 1), a), {})

const usuarios = []
try {
  const [A, B, C, E, F] = await Promise.all(['a', 'b', 'c', 'e', 'f'].map(crearUsuario)); usuarios.push(A, B, C, E, F)
  const tokA = await iniciarSesion(A), tokB = await iniciarSesion(B)
  const cuerpoA = (n = 0) => ({ bucket: 'comprobantes', path: `${A.hogar}/prueba-${n}.pdf` })

  await comprobar('L01', `150 solicitudes de A con 20 simultáneas: exactamente ${MAX} se procesan y 90 se limitan`, async () => {
    const r = await conLimite(Array.from({ length: 150 }, (_, i) => () => validar(tokA, cuerpoA(i))), 20)
    const c = contar(r)
    assert.equal(c[429], 150 - MAX, `429: ${JSON.stringify(c)}`)
    assert.equal(c[404], MAX, `404 (procesadas, el archivo no existe): ${JSON.stringify(c)}`)
    assert.ok(r.filter((x) => x.status === 429).every((x) => Number(x.headers.get('retry-after')) >= 1), 'toda respuesta 429 trae Retry-After')
    assert.equal(intentos(A.id), MAX, 'la base de datos registró exactamente el máximo (persistencia)')
  })
  await comprobar('L01b', 'estrés: 150 solicitudes TODAS a la vez de F (el servidor local puede fallar bajo carga): nunca se procesan más del máximo, ninguna respuesta inesperada y el cupo persistido no supera el máximo', async () => {
    const tokF = await iniciarSesion(F)
    const r = await Promise.all(Array.from({ length: 150 }, (_, i) => validar(tokF, { bucket: 'comprobantes', path: `${F.hogar}/estres-${i}.pdf` }).catch(() => ({ status: 0, headers: new Headers() }))))
    const c = contar(r)
    assert.ok((c[404] ?? 0) <= MAX, `procesadas: ${JSON.stringify(c)}`)
    assert.ok(Object.keys(c).every((k) => ['0', '404', '429', '500', '503'].includes(k)), `respuestas inesperadas: ${JSON.stringify(c)}`)
    assert.ok(intentos(F.id) <= MAX, `intentos persistidos: ${intentos(F.id)}`)
    console.log('   · distribución:', JSON.stringify(c), '· intentos persistidos:', intentos(F.id))
  })
  await comprobar('L02', 'con el cupo agotado, cambiar bucket, ruta, tamaño del cuerpo o campos de identidad no lo evade', async () => {
    const variantes = [
      { bucket: 'avatares', path: `${A.id}/otra.png` },
      { bucket: 'comprobantes', path: `${A.hogar}/distinta/ruta/larga.pdf` },
      { ...cuerpoA(1), user_id: B.id, usuario: B.id, p_user: B.id, userId: B.id },
      { ...cuerpoA(2), accion: 'validar ', extra: 'x'.repeat(5000) },
      { bucket: 'comprobantes' }, {},
    ]
    for (const v of variantes) assert.equal((await validar(tokA, v)).status, 429, JSON.stringify(v).slice(0, 60))
    assert.equal(intentos(B.id), 0, 'ningún intento se le atribuyó a B')
  })
  await comprobar('L03', 'cabeceras falsificadas (X-Forwarded-For, X-User-Id, x-client-info) y una sesión nueva del mismo usuario siguen limitadas', async () => {
    assert.equal((await validar(tokA, cuerpoA(3), { 'X-Forwarded-For': '203.0.113.9', 'X-User-Id': B.id, 'x-client-info': 'otro-cliente' })).status, 429)
    assert.equal((await validar(await iniciarSesion(A), cuerpoA(4))).status, 429)
  })
  await comprobar('L04', 'otra persona (B) no se ve afectada por el cupo agotado de A', async () => {
    assert.equal((await validar(tokB, { bucket: 'comprobantes', path: `${B.hogar}/prueba.pdf` })).status, 404)
    assert.equal(intentos(B.id), 1)
  })
  await comprobar('L05', 'sin sesión o con un JWT inválido: 401 y no consume cupo de nadie', async () => {
    const antes = Number(D.sql('select count(*) from public.validation_attempts'))
    assert.equal((await fetch(`${D.base}/functions/v1/validate-upload`, { method: 'POST', headers: { apikey: D.anon, ...J }, body: JSON.stringify(cuerpoA()) })).status, 401)
    assert.ok([401, 403].includes((await validar('no.es.un.jwt', cuerpoA())).status))
    assert.ok([401, 403].includes((await validar(`${tokA.slice(0, -4)}AAAA`, cuerpoA())).status), 'firma alterada')
    assert.equal(Number(D.sql('select count(*) from public.validation_attempts')), antes)
  })
  await comprobar('L06', `descartar tiene su propio cupo (${MAX_DESCARTAR}): sigue funcionando con validar agotado y también se limita`, async () => {
    assert.equal((await validar(tokA, { ...cuerpoA(5), accion: 'descartar' })).status, 200)
    const r = await conLimite(Array.from({ length: MAX_DESCARTAR + 20 }, (_, i) => () => validar(tokA, { ...cuerpoA(i), accion: 'descartar' })), 20)
    const c = contar(r)
    assert.equal(c[429], 21, JSON.stringify(c)) // 1 previo + 119 admitidos = 120; los 21 restantes se limitan
    assert.equal(intentos(A.id, 'descartar'), MAX_DESCARTAR)
  })
  await comprobar('L07', 'decisión atómica en la base: 250 llamadas con 40 simultáneas a la función permiten exactamente el máximo', async () => {
    const r = await conLimite(Array.from({ length: 250 }, () => () => rpc({ p_user: C.id, p_kind: 'validar', p_max: MAX, p_ventana_seg: 3600 }).then((x) => x.json())), 40)
    assert.equal(r.filter((x) => x[0].permitido).length, MAX)
    assert.equal(intentos(C.id), MAX)
  })
  await comprobar('L08', 'la función de decisión NO es invocable con una sesión de usuario ni como anon (no se puede vaciar el cupo ni suplantar)', async () => {
    for (const token of [tokB, D.anon]) {
      const r = await fetch(`${D.base}/rest/v1/rpc/registrar_intento_validacion`, { method: 'POST', headers: { apikey: D.anon, Authorization: `Bearer ${token}`, ...J }, body: JSON.stringify({ p_user: A.id, p_kind: 'validar', p_max: 1000 }) })
      assert.ok(r.status === 401 || r.status === 403 || r.status === 404, `estado ${r.status}`)
    }
    const t = await fetch(`${D.base}/rest/v1/validation_attempts?select=*`, { headers: { apikey: D.anon, Authorization: `Bearer ${tokB}` } })
    assert.ok(t.status >= 400 || (await t.json()).length === 0, 'B no ve intentos')
    const d = await fetch(`${D.base}/rest/v1/validation_attempts?user_id=eq.${A.id}`, { method: 'DELETE', headers: { apikey: D.anon, Authorization: `Bearer ${tokA}` } })
    assert.ok(d.status >= 400 || intentos(A.id) === MAX, 'A no puede vaciar su propio cupo')
    assert.equal(intentos(A.id), MAX)
  })
  await comprobar('L09', 'parámetros abusivos (máximo enorme, ventana mínima) se rechazan aunque se tenga la clave de servicio', async () => {
    assert.ok(!(await rpc({ p_user: E.id, p_kind: 'validar', p_max: 100000, p_ventana_seg: 3600 })).ok)
    assert.ok(!(await rpc({ p_user: E.id, p_kind: 'validar', p_max: 5, p_ventana_seg: 1 })).ok)
    assert.equal(intentos(E.id), 0)
  })
  await comprobar('L10', 'ventana deslizante: tras 2 h los intentos dejan de contar y el cupo se recupera', async () => {
    D.sql(`update public.validation_attempts set created_at = now() - interval '2 hours' where user_id='${A.id}' and kind='validar'`)
    assert.equal((await validar(tokA, cuerpoA(9))).status, 404)
  })
  await comprobar('L11', 'fail-closed: si la base no puede decidir (permiso revocado) responde 503 y no procesa nada', async () => {
    D.sql('revoke execute on function public.registrar_intento_validacion(uuid, text, int, int) from service_role')
    try {
      const antes = intentos(E.id)
      const tokE = await iniciarSesion(E)
      assert.equal((await validar(tokE, { bucket: 'comprobantes', path: `${E.hogar}/x.pdf` })).status, 503)
      assert.equal((await validar(tokE, { bucket: 'comprobantes', path: `${E.hogar}/x.pdf`, accion: 'descartar' })).status, 503)
      assert.equal(intentos(E.id), antes)
    } finally {
      D.sql('grant execute on function public.registrar_intento_validacion(uuid, text, int, int) to service_role')
    }
    assert.equal((await validar(await iniciarSesion(E), { bucket: 'comprobantes', path: `${E.hogar}/x.pdf` })).status, 404, 'se recupera al restaurar el permiso')
  })
  await comprobar('L12', 'el mantenimiento elimina solo intentos de más de 24 h', async () => {
    D.sql(`insert into public.validation_attempts (user_id, kind, created_at) values ('${E.id}', 'validar', now() - interval '30 hours')`)
    const antes = Number(D.sql('select count(*) from public.validation_attempts'))
    const n = Number((await (await fetch(`${D.base}/rest/v1/rpc/purgar_intentos_validacion`, { method: 'POST', headers: servicio, body: '{}' })).json()))
    assert.ok(n >= 1)
    assert.equal(Number(D.sql('select count(*) from public.validation_attempts')), antes - n)
    assert.ok(intentos(C.id) === MAX, 'lo reciente se conserva')
  })
} finally {
  for (const u of usuarios) if (u?.id) await fetch(`${D.base}/auth/v1/admin/users/${u.id}`, { method: 'DELETE', headers: servicio })
  console.log(`\nLimpieza: usuarios ficticios restantes = ${D.sql(`select count(*) from auth.users where email like 'limite-%-${sufijo}@example.test'`)}`)
}
const fallos = resultados.filter((r) => !r.ok)
const salida = D.salida(`limite-${new Date().toISOString().replace(/[:.]/g, '-')}`).replace('aislamiento-gate1', 'limite-validaciones')
mkdirSync(salida.slice(0, salida.lastIndexOf('/')), { recursive: true })
writeFileSync(salida, JSON.stringify({ fecha: new Date().toISOString(), destino: D.destino, ...(D.ref ? { proyecto: D.ref } : {}), total: resultados.length, fallos: fallos.length, resultados }, null, 2))
console.log(`${resultados.length - fallos.length}/${resultados.length} comprobaciones superadas · detalle en ${salida}`)
process.exit(fallos.length ? 1 : 0)

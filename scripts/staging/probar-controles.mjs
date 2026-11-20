// Pruebas (sin red ni efectos) de: resolución fail-closed del destino de la auditoría/siembra y plan de datos sintéticos. Uso: npm run staging:controles
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { elegirDestino, resolverDestino, VARIABLES_STAGING } from '../lib/destino-auditoria.mjs'
import { ErrorDeGuardia, REF_PRODUCCION } from './lib/guardia.mjs'
import { PREFIJO, aleatorio, generarPlan, verificarPlanSintetico } from './lib/plan-sintetico.mjs'

let n = 0
const prueba = (nombre, fn) => { fn(); n++; console.log(`✔ ${nombre}`) }
const lanza = (fn, re) => { try { fn() } catch (e) { return e instanceof ErrorDeGuardia && (!re || re.test(e.message)) } return false }
const REF = 'abcdefghij0123456789'
const io = { estadoLocal: () => ({ API_URL: 'http://127.0.0.1:54321', ANON_KEY: 'a', SERVICE_ROLE_KEY: 's' }), psqlLocal: () => 'local', psqlRemoto: () => 'remoto' }
const base = { STAGING_API_URL: `https://${REF}.supabase.co`, STAGING_ANON_KEY: 'a', STAGING_SERVICE_KEY: 's', STAGING_DB_URL: `postgresql://postgres.${REF}:x@aws-0.pooler.supabase.com:5432/postgres`, STAGING_REF: REF, CONFIRMO_STAGING: 'si-es-staging' }

// Destino
prueba('el destino por defecto es local y solo acepta destinos conocidos', () => {
  assert.equal(elegirDestino([]), 'local')
  assert.equal(elegirDestino(['--destino=staging']), 'staging')
  assert.ok(lanza(() => elegirDestino(['--destino=produccion'])))
})
prueba('local: acepta Supabase local y rechaza una URL que no lo es', () => {
  assert.equal(resolverDestino('local', {}, io).hospedado, false)
  assert.ok(lanza(() => resolverDestino('local', {}, { ...io, estadoLocal: () => ({ API_URL: `https://${REF}.supabase.co` }) }), /local/))
})
prueba('staging: acepta una configuración completa y autorizada', () => {
  const d = resolverDestino('staging', base, io)
  assert.equal(d.ref, REF)
  assert.equal(d.hospedado, true)
  assert.match(d.salida('x'), /^qa\/staging\//)
})
prueba('staging: sin confirmación explícita se niega', () => {
  assert.ok(lanza(() => resolverDestino('staging', { ...base, CONFIRMO_STAGING: undefined }, io), /CONFIRMO_STAGING/))
  assert.ok(lanza(() => resolverDestino('staging', { ...base, CONFIRMO_STAGING: 'si' }, io)))
})
prueba('staging: falta cualquier variable → se niega, nombrando cuál', () => {
  for (const v of VARIABLES_STAGING) assert.ok(lanza(() => resolverDestino('staging', { ...base, [v]: undefined }, io), new RegExp(v)), v)
})
prueba('staging: la referencia de producción se rechaza aunque esté en la lista blanca', () => {
  const prod = { ...base, STAGING_API_URL: `https://${REF_PRODUCCION}.supabase.co`, STAGING_REF: REF_PRODUCCION, STAGING_DB_URL: `postgresql://postgres:x@db.${REF_PRODUCCION}.supabase.co:5432/postgres` }
  assert.ok(lanza(() => resolverDestino('staging', prod, io), /PRODUCCIÓN/))
})
prueba('staging: una cadena de conexión de OTRO proyecto (p. ej. producción) se rechaza', () => {
  assert.ok(lanza(() => resolverDestino('staging', { ...base, STAGING_DB_URL: `postgresql://postgres:x@db.${REF_PRODUCCION}.supabase.co:5432/postgres` }, io), /no corresponde/))
})
prueba('staging: una URL local o de otra referencia no autorizada se rechaza', () => {
  assert.ok(lanza(() => resolverDestino('staging', { ...base, STAGING_API_URL: 'http://127.0.0.1:54321' }, io)))
  assert.ok(lanza(() => resolverDestino('staging', { ...base, STAGING_API_URL: 'https://zzzzzzzzzzzzzzzzzzzz.supabase.co' }, io), /lista/))
})
prueba('staging nunca consulta el estado local (no mezcla claves de desarrollo)', () => {
  let llamado = false
  resolverDestino('staging', base, { ...io, estadoLocal: () => { llamado = true; return {} } })
  assert.equal(llamado, false)
})

// Plan sintético
prueba('el plan es determinista: misma semilla, mismo plan; otra semilla, otro plan', () => {
  const o = { hoy: '2026-11-20' }
  assert.deepEqual(generarPlan({ semilla: 1, ...o }), generarPlan({ semilla: 1, ...o }))
  assert.notDeepEqual(generarPlan({ semilla: 1, ...o }), generarPlan({ semilla: 2, ...o }))
  const a = aleatorio(7), b = aleatorio(7)
  assert.equal(a(), b())
})
prueba('todo dato del plan es sintético: prefijo SINT-, dominio de pruebas, importes acotados', () => {
  const plan = generarPlan({ hoy: '2026-11-20' })
  assert.deepEqual(verificarPlanSintetico(plan), [])
  assert.ok(plan.every((u) => u.correo.endsWith('@example.test') && u.nombre.startsWith(PREFIJO)))
  assert.ok(plan.flatMap((u) => u.gastos).every((g) => g.importe > 0 && g.importe < 1000 && g.descripcion.startsWith(PREFIJO)))
})
prueba('el verificador detecta datos que no son sintéticos', () => {
  const plan = generarPlan({ hoy: '2026-11-20' })
  assert.ok(verificarPlanSintetico([{ ...plan[0], correo: 'persona@gmail.com' }]).length > 0)
  assert.ok(verificarPlanSintetico([{ ...plan[0], gastos: [{ descripcion: 'Alquiler real', importe: 800, fecha: '2026-11-20' }] }]).length > 0)
})
prueba('los parámetros fuera de rango se rechazan', () => {
  assert.throws(() => generarPlan({ usuarios: 0 }))
  assert.throws(() => generarPlan({ usuarios: 6 }))
  assert.throws(() => generarPlan({ gastosPorUsuario: 61 }))
  assert.throws(() => generarPlan({ dominio: 'no es un dominio' }))
})

// Auditoría del historial de Git (en un repositorio temporal: se planta un secreto, se borra en un commit posterior y la auditoría aún lo halla)
prueba('la auditoría del historial halla un secreto borrado después y no imprime su valor; sin secretos sale limpia', () => {
  const dir = mkdtempSync(join(tmpdir(), 'gd-hist-'))
  const git = (...a) => execFileSync('git', a, { cwd: dir, stdio: 'pipe' })
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url')
  const firma = 'firmaDePruebaFirmaDePrueba12'
  const correr = () => { try { return { codigo: 0, salida: execFileSync('node', [resolve('scripts/auditar-historial-git.mjs')], { cwd: dir, encoding: 'utf8', stdio: 'pipe' }) } } catch (e) { return { codigo: e.status, salida: String(e.stdout) } } }
  try {
    git('init', '-q'); git('config', 'user.email', 't@example.test'); git('config', 'user.name', 't')
    writeFileSync(join(dir, 'ok.txt'), 'nada\n'); git('add', '-A'); git('commit', '-qm', 'limpio')
    assert.equal(correr().codigo, 0)
    const jwt = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ role: 'service_role', iss: 'x' })}.${firma}`
    writeFileSync(join(dir, 'a.ts'), `const k = "${jwt}"\n`); git('add', '-A'); git('commit', '-qm', 'añade'); git('rm', '-q', 'a.ts'); git('commit', '-qm', 'borra')
    const r = correr()
    assert.equal(r.codigo, 1)
    assert.match(r.salida, /a\.ts \(token JWT\)/)
    assert.ok(!r.salida.includes(firma), 'no debe imprimir el valor')
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

console.log(`\n${n} pruebas de controles de staging superadas.`)

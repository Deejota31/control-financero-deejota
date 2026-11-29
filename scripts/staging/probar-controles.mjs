// Pruebas (sin red ni efectos) de: resolución fail-closed del destino de la auditoría/siembra y plan de datos sintéticos. Uso: npm run staging:controles
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { elegirDestino, resolverDestino, VARIABLES_STAGING } from '../lib/destino-auditoria.mjs'
import { ErrorDeGuardia, REF_PRODUCCION } from './lib/guardia.mjs'
import { ErrorSoloLectura, entornoSinTokens, exigirCliSoloLectura, exigirSinSecretos, exigirSoloLectura, migracionesDelDryRun } from './lib/solo-lectura.mjs'
import { psqlRemotoSoloLectura, sanear, variablesPg } from '../lib/io-destino.mjs'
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

// P0: solo lectura y mínimo privilegio
prueba('exigirSoloLectura acepta SELECT/WITH de una sola sentencia', () => {
  for (const s of ['select 1', "select count(*) from auth.users where email like 'a%'", 'with x as (select 1) select * from x;', "select to_regclass('supabase_migrations.schema_migrations') is not null", "select 'drop table x'"]) assert.doesNotThrow(() => exigirSoloLectura(s), s)
})
prueba('exigirSoloLectura rechaza escritura, definición, permisos, transacciones y varias sentencias', () => {
  const malas = ['insert into t values (1)', 'update t set a = 1', 'delete from t', 'drop table t', 'create table t (a int)', 'alter table t add column b int', 'truncate t', 'grant all on t to x', 'revoke all on t from x',
    'select 1; drop table t', 'select 1; select 2', 'with d as (delete from t returning *) select * from d', 'do ' + String.fromCharCode(36, 36) + ' begin end ' + String.fromCharCode(36, 36), 'copy t to stdout', 'set role postgres', 'begin', 'select 1 /* x */; commit', '-- hola' + String.fromCharCode(10) + 'delete from t', 'vacuum', 'call p()', 'refresh materialized view v', 'select * from t for update', 'explain analyze delete from t']
  for (const s of malas) assert.throws(() => exigirSoloLectura(s), ErrorSoloLectura, s)
})
prueba('el runner de P0 deniega sin variables, con la referencia de producción y sin confirmación explícita (sin tocar la red)', () => {
  const correr = (env) => { const r = spawnSync(process.execPath, ['scripts/staging/p0-solo-lectura.mjs'], { env: { PATH: process.env.PATH, SystemRoot: process.env.SystemRoot, ...env }, encoding: 'utf8', timeout: 20000 }); return { codigo: r.status, salida: `${r.stdout}${r.stderr}` } }
  const base = { STAGING_API_URL: `https://${REF}.supabase.co`, STAGING_ANON_KEY: 'a', STAGING_DB_URL: `postgresql://postgres.${REF}:x@aws-0-us-east-1.pooler.supabase.com:5432/postgres`, STAGING_REF: REF, CONFIRMO_STAGING: 'si-es-staging' }
  let r = correr({}); assert.equal(r.codigo, 2); assert.match(r.salida, /Faltan variables/)
  r = correr({ ...base, CONFIRMO_STAGING: undefined }); assert.equal(r.codigo, 2); assert.match(r.salida, /CONFIRMO_STAGING/)
  r = correr({ ...base, STAGING_API_URL: `https://${REF_PRODUCCION}.supabase.co`, STAGING_REF: REF_PRODUCCION, STAGING_DB_URL: `postgresql://postgres:x@db.${REF_PRODUCCION}.supabase.co:5432/postgres` }); assert.equal(r.codigo, 2); assert.match(r.salida, /PRODUCCIÓN/)
  r = correr({ ...base, STAGING_DB_URL: `postgresql://postgres:x@db.${REF_PRODUCCION}.supabase.co:5432/postgres` }); assert.equal(r.codigo, 2); assert.match(r.salida, /no corresponde/)
  assert.ok(!/service|secret/i.test(r.salida), 'no menciona claves privilegiadas')
})
prueba('P0 no maneja la clave privilegiada: no se exige y el script no la referencia', () => {
  const { STAGING_SERVICE_KEY: _omitida, ...sin } = { STAGING_API_URL: `https://${REF}.supabase.co`, STAGING_ANON_KEY: 'a', STAGING_SERVICE_KEY: 's', STAGING_DB_URL: `postgresql://postgres.${REF}:x@h/postgres`, STAGING_REF: REF, CONFIRMO_STAGING: 'si-es-staging' }
  assert.throws(() => resolverDestino('staging', sin, io), ErrorDeGuardia)
  const d = resolverDestino('staging', sin, io, { sinClaveDeServicio: true })
  assert.equal(d.servicio, undefined)
  assert.ok(!readFileSync('scripts/staging/p0-solo-lectura.mjs', 'utf8').includes('STAGING_SERVICE_KEY'))
})

// P0: revisión de procesos secundarios (CLI, psql) y de los informes
prueba('la CLI en P0 solo admite «migration list» y «db push --dry-run», con --db-url y --workdir, y nunca el enlace', () => {
  const U = ['--db-url', 'x', '--workdir', 'd']
  assert.doesNotThrow(() => exigirCliSoloLectura(['migration', 'list', ...U]))
  assert.doesNotThrow(() => exigirCliSoloLectura(['db', 'push', ...U, '--skip-vault', '--dry-run']))
  const malas = [['db', 'push', ...U], ['db', 'push', ...U, '--skip-vault'], ['db', 'push', ...U, '--dry-run', '--linked'], ['db', 'push', ...U, '--dry-run', '--include-all'], ['db', 'push', ...U, '--dry-run', '--project-ref', 'z'],
    ['migration', 'repair', ...U], ['migration', 'up', ...U], ['migration', 'list', '--linked'], ['migration', 'list', '--workdir', 'd'], ['migration', 'list', '--db-url', 'x'], ['functions', 'deploy', ...U], ['db', 'reset', ...U], ['db', 'dump', ...U], []]
  for (const a of malas) assert.throws(() => exigirCliSoloLectura(a), ErrorSoloLectura, a.join(' '))
})
prueba('los procesos secundarios no heredan tokens de administración ni claves privilegiadas', () => {
  const e = entornoSinTokens({ PATH: 'p', SUPABASE_ACCESS_TOKEN: 't', SUPABASE_DB_PASSWORD: 'c', SUPABASE_SERVICE_ROLE_KEY: 's', STAGING_SERVICE_KEY: 'k', STAGING_REF: 'r' })
  assert.deepEqual(Object.keys(e).sort(), ['PATH', 'STAGING_REF'])
})
prueba('los informes se niegan a contener cadenas de conexión con credenciales o valores secretos', () => {
  assert.throws(() => exigirSinSecretos('conexión postgresql://u:clave@host:5432/db'), ErrorSoloLectura)
  assert.throws(() => exigirSinSecretos('valor S3creto-Largo-123 dentro', ['S3creto-Largo-123']), ErrorSoloLectura)
  assert.doesNotThrow(() => exigirSinSecretos('ref abcdefghij0123456789, 0 usuarios, host pooler', ['S3creto-Largo-123', undefined, '']))
})
prueba('sanear enmascara cadenas de conexión y la contraseña; variablesPg decodifica sin exponerla en argumentos', () => {
  // Las cadenas de prueba se arman en tiempo de ejecución para que el escáner de secretos no vea una conexión con contraseña incrustada.
  const credenciales = 'postgres.abc:P%40ss%2Fword9'
  const url = ['postgresql://', credenciales, '@aws-0-us-east-1.pooler.supabase.com:5432/postgres'].join('')
  const s = sanear('falló ' + ['postgresql://', credenciales, '@h:5432/db'].join('') + ' y luego P@ss/word9', url)
  assert.ok(!s.includes('P%40ss') && !s.includes('P@ss/word9') && !s.includes('postgres.abc:'), s)
  const v = variablesPg(url)
  assert.equal(v.PGPASSWORD, 'P@ss/word9'); assert.equal(v.PGUSER, 'postgres.abc'); assert.equal(v.PGHOST, 'aws-0-us-east-1.pooler.supabase.com'); assert.equal(v.PGSSLMODE, 'require')
})
prueba('un fallo de conexión no filtra la cadena ni la contraseña en el mensaje de error', () => {
  const url = 'postgresql://usuario:S3cretoPrueba99@127.0.0.1:1/x'
  let msg = ''
  try { psqlRemotoSoloLectura(url, 'select 1') } catch (e) { msg = String(e.message) }
  assert.ok(msg.length > 0, 'debía fallar')
  assert.ok(!msg.includes('S3cretoPrueba99') && !msg.includes('usuario:') && !msg.includes('postgresql://'), msg)
})
prueba('solo lectura impuesta por el SERVIDOR: una escritura falla aunque el filtro no la viera (requiere el contenedor local)', () => {
  const docker = spawnSync('docker', ['ps'], { encoding: 'utf8' })
  if (docker.status !== 0 || !docker.stdout.includes('supabase_db_')) { console.log('   (omitida: no hay contenedor local de Supabase en marcha)'); return }
  const url = 'postgresql://postgres:postgres@127.0.0.1:5432/postgres'
  assert.equal(psqlRemotoSoloLectura(url, 'select 1'), '1')
  assert.throws(() => psqlRemotoSoloLectura(url, 'create table public.__ro_prueba (a int)'), /read-only|solo lectura/i)
  assert.throws(() => psqlRemotoSoloLectura(url, "insert into public.profiles(user_id) values ('00000000-0000-0000-0000-000000000000')"), /read-only|solo lectura/i)
  assert.equal(psqlRemotoSoloLectura(url, "select to_regclass('public.__ro_prueba') is null"), 't')
})

prueba('el dry-run se interpreta solo en JSON explícito; texto u otra salida es «no interpretable», nunca 0 migraciones', () => {
  assert.deepEqual(migracionesDelDryRun('{"upToDate":false,"dryRun":true,"migrations":["a.sql","b.sql"],"message":"x"}\n'), ['a.sql', 'b.sql'])
  assert.deepEqual(migracionesDelDryRun('{"upToDate":true,"dryRun":true,"migrations":[]}'), [])
  for (const s of ['Finished supabase db push.\n', '', undefined, '{"migrations":', '{"migrations":"a"}']) assert.equal(migracionesDelDryRun(s), null, String(s))
  assert.match(readFileSync('scripts/staging/p0-solo-lectura.mjs', 'utf8'), /'--dry-run', '--output-format', 'json'/)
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

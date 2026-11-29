// P0 · Verificaciones PREVIAS de staging. SOLO LECTURA Y COMPARACIÓN. Uso (en TU terminal, con las variables de proceso ya definidas):
//   node scripts/staging/p0-solo-lectura.mjs              → contra staging (exige STAGING_API_URL, STAGING_ANON_KEY, STAGING_DB_URL, STAGING_REF y CONFIRMO_STAGING)
//   node scripts/staging/p0-solo-lectura.mjs --destino=local   → ensayo contra Supabase local (para probar el propio script)
// Qué NO hace: no aplica migraciones, no despliega funciones, no crea usuarios, no modifica Auth, no instala extensiones, no programa tareas, no usa
// la clave privilegiada (ni siquiera se le pide) ni tokens de administración, no repara el historial. Toda consulta SQL pasa por `exigirSoloLectura`.
// El resultado se guarda en qa/staging/ (no versionado) sin secretos: solo referencias, nombres y conteos.
import { spawnSync, execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync, copyFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { resolverDestino } from '../lib/destino-auditoria.mjs'
import { estadoLocal, psqlRemotoSoloLectura, sanear } from '../lib/io-destino.mjs'
import { ErrorDeGuardia, REF_PRODUCCION } from './lib/guardia.mjs'
import { entornoSinTokens, exigirCliSoloLectura, exigirSinSecretos, exigirSoloLectura, migracionesDelDryRun } from './lib/solo-lectura.mjs'

// Ningún error puede imprimir credenciales ni una línea de comandos: todo se sanea y se corta sin traza.
const manejarError = (e) => { console.error(`✘ Error: ${sanear(e?.message ?? e, process.env.STAGING_DB_URL).split('\n')[0]}`); process.exit(3) }
process.on('uncaughtException', manejarError)
process.on('unhandledRejection', manejarError)
const local = process.argv.includes('--destino=local')
const URL_LOCAL_PSQL = 'postgresql://postgres:postgres@127.0.0.1:5432/postgres'   // dentro del contenedor local
const URL_LOCAL_CLI = 'postgresql://postgres:postgres@127.0.0.1:54322/postgres'    // desde el equipo
const resultados = []
const marca = (id, ok, texto, bloqueante = true) => { resultados.push({ id, ok: ok === null ? null : Boolean(ok), texto, bloqueante }); console.log(`${ok === null ? 'ℹ' : ok ? '✔' : '✘'} ${id} ${texto}`) }

let D
try {
  D = resolverDestino(local ? 'local' : 'staging', process.env, { estadoLocal, psqlLocal: (c) => psqlRemotoSoloLectura(URL_LOCAL_PSQL, c), psqlRemoto: psqlRemotoSoloLectura }, { sinClaveDeServicio: true })
} catch (e) {
  if (e instanceof ErrorDeGuardia) { console.error(`✘ DENEGADO por la guardia: ${e.message}`); process.exit(2) }
  throw e
}
const q = (consulta) => D.sql(exigirSoloLectura(consulta))
const dbUrl = local ? URL_LOCAL_CLI : process.env.STAGING_DB_URL
// La CLI solo se invoca con la lista blanca de solo lectura, con un entorno sin tokens de administración y sin heredar el enlace del repositorio (workdir temporal).
const cli = (args) => spawnSync(process.execPath, ['node_modules/supabase/dist/supabase.js', ...exigirCliSoloLectura(args)], { encoding: 'utf8', maxBuffer: 1 << 26, env: entornoSinTokens(process.env) })

// ── 1. Aislamiento
console.log(`\n== 1. Aislamiento (${local ? 'ENSAYO LOCAL' : 'staging'}) ==`)
marca('A1', !local ? D.ref !== REF_PRODUCCION : true, local ? 'ensayo local: sin referencia remota' : `ref verificado: ${D.ref} (distinto de producción)`)
const host = (() => { try { return new URL(dbUrl).hostname } catch { return '' } })()
const region = /aws-\d+-([a-z0-9-]+)\.pooler\.supabase\.com/.exec(host)?.[1]
marca('A2', null, region ? `región deducida del host del pooler: ${region} (contrasta con la que viste al crear el proyecto)` : 'región no deducible del host (conexión directa): confirma en Settings → General')
const enlazado = existsSync('supabase/.temp/project-ref') ? readFileSync('supabase/.temp/project-ref', 'utf8').trim() : null
marca('A3', enlazado === null ? true : null, enlazado === null ? 'el repositorio no tiene ningún proyecto enlazado' : `AVISO: el repositorio está ENLAZADO al proyecto ${enlazado === REF_PRODUCCION ? 'de PRODUCCIÓN' : enlazado} (supabase/.temp). Todo comando de la CLI que no lleve destino explícito (o use --linked) actuaría sobre él: este P0 y el plan usan siempre --db-url y --workdir temporal, nunca el enlace`)
const conProd = Object.entries(process.env).filter(([, v]) => typeof v === 'string' && v.includes(REF_PRODUCCION)).map(([k]) => k)
marca('A4', conProd.length === 0, conProd.length ? `variables de entorno con la referencia de PRODUCCIÓN: ${conProd.join(', ')}` : 'ninguna variable de entorno de esta sesión contiene la referencia de producción')
marca('A5', null, 'organización: no verificable por script; confírmala en la barra del panel (Deejota Staging, plan Free)')

// ── 2. Estado de la base (solo SELECT)
console.log('\n== 2. Estado de la base ==')
const [base, usuarios, tablas, objetos, buckets] = q("select current_database() || '|' || (select count(*) from auth.users) || '|' || (select count(*) from information_schema.tables where table_schema = 'public') || '|' || (select count(*) from storage.objects) || '|' || (select count(*) from storage.buckets)").split('|')
marca('B1', local ? null : usuarios === '0' && tablas === '0' && objetos === '0' && buckets === '0', `base «${base}»: usuarios ${usuarios}, tablas en public ${tablas}, objetos de Storage ${objetos}, buckets ${buckets}${local ? ' (en local no se espera vacío)' : ' (esperado: todo 0)'}`)
const hayHistorial = q("select to_regclass('supabase_migrations.schema_migrations') is not null") === 't'
const versiones = hayHistorial ? q('select coalesce(string_agg(version, \',\' order by version), \'\') from supabase_migrations.schema_migrations').split(',').filter(Boolean) : []
marca('B2', local ? null : !hayHistorial || versiones.length === 0, `historial remoto de migraciones: ${hayHistorial ? `${versiones.length} versiones` : 'no existe la tabla'}${local ? '' : ' (esperado en una base nueva: ninguna)'}`)
if (!local && versiones.length) marca('B2b', false, `HISTORIAL NO VACÍO: ${versiones.join(', ')} → detener y presentar las diferencias; NO reparar`)
const [dis, fun, pol] = q("select (select count(*) from pg_trigger where tgname like '!_!_prueba%' escape '!') || '|' || (select count(*) from pg_proc where proname like '!_!_prueba%' escape '!') || '|' || (select count(*) from pg_policies where policyname like '!_!_prueba%' escape '!')").split('|')
marca('B3', dis === '0' && fun === '0' && pol === '0', `consulta de limpieza: disparadores de prueba ${dis}, funciones de prueba ${fun}, políticas de prueba ${pol} (esperado 0, 0, 0)`)
marca('B4', null, `extensiones: ${q("select coalesce(string_agg(name || ':' || coalesce(installed_version, 'no instalada'), ', ' order by name), '') from pg_available_extensions where name in ('pg_cron', 'pg_net', 'supabase_vault')")}`)
marca('B5', null, q('select version()').split(' on ')[0])

// ── 3. Estado de Auth (endpoint público de ajustes; no requiere credenciales privilegiadas)
console.log('\n== 3. Estado de Auth (visto desde fuera, con la clave pública) ==')
try {
  const r = await fetch(`${D.base}/auth/v1/settings`, { headers: { apikey: D.anon }, signal: AbortSignal.timeout(15000) })
  const s = await r.json()
  const activos = Object.entries(s.external ?? {}).filter(([k, v]) => v === true && k !== 'email').map(([k]) => k)
  marca('C1', local ? null : s.disable_signup === true, `registro de nuevos usuarios desactivado (disable_signup): ${s.disable_signup}`)
  marca('C2', local ? null : activos.length === 0, `proveedores sociales/otros habilitados además de email: ${activos.length ? activos.join(', ') : 'ninguno'}`)
  marca('C3', local ? null : s.mailer_autoconfirm === false, `confirmación de correo exigida (mailer_autoconfirm=false): ${s.mailer_autoconfirm === false}`)
  marca('C4', null, `email habilitado: ${s.external?.email}; usuarios anónimos: ${s.external?.anonymous_users ?? 'n/d'}; teléfono: ${s.external?.phone}`)
  marca('C5', null, 'no visibles desde fuera (confírmalos con tu captura del panel): vinculación manual activada, contraseña mínima 10 y requisitos, enlaces mágicos apagados, hook sin configurar')
} catch (e) { marca('C0', false, `no se pudo leer /auth/v1/settings: ${String(e.message).split('\n')[0]}`) }

// ── 4. Inventario local y comparación con el plan
console.log('\n== 4. Inventario local de migraciones ==')
const archivos = readdirSync('supabase/migrations').filter((f) => f.endsWith('.sql')).sort()
const sha = (b) => createHash('sha256').update(b).digest('hex')
const plan = readFileSync('docs/gate2.5/12_PLAN_APLICACION_CONTROLADA.md', 'utf8')
const delPlan = new Map([...plan.matchAll(/\|\s*`(\d{14})`\s*\|[^\n]*?\|\s*`([0-9a-f]{64})`\s*\|/g)].map((m) => [m[1], m[2]]))
const distintos = archivos.filter((f) => delPlan.get(f.slice(0, 14)) !== sha(readFileSync(join('supabase/migrations', f))))
marca('D1', archivos.length === 36, `${archivos.length} migraciones locales (esperadas 36)`)
marca('D2', distintos.length === 0 && delPlan.size === 36, distintos.length ? `SHA-256 distinto del plan: ${distintos.join(', ')}` : 'SHA-256 de las 36 idéntico al inventario del plan')
const sucio = execFileSync('git', ['status', '--porcelain', '--', 'supabase/migrations'], { encoding: 'utf8' }).trim()
marca('D3', sucio === '', sucio ? `migraciones con cambios sin commitear: ${sucio}` : 'carpeta de migraciones sin cambios respecto al commit')
marca('D4', null, `commit: ${execFileSync('git', ['rev-parse', '--short', 'HEAD'], { encoding: 'utf8' }).trim()}`)

// ── 5. Método de lotes: directorio temporal acumulativo + dry-run (NO aplica nada)
console.log('\n== 5. Método de lotes (dry-run del lote A1) ==')
const TOPE_A1 = '20261026000006'
const tmp = mkdtempSync(join(tmpdir(), 'deejota-p0-'))
try {
  mkdirSync(join(tmp, 'supabase', 'migrations'), { recursive: true })
  copyFileSync('supabase/config.toml', join(tmp, 'supabase', 'config.toml'))
  marca('E0', !existsSync(join(tmp, 'supabase', '.temp')), 'el directorio de trabajo temporal no hereda ningún enlace de proyecto (sin .temp)')
  for (const f of archivos.filter((x) => x.slice(0, 14) <= TOPE_A1)) copyFileSync(join('supabase/migrations', f), join(tmp, 'supabase', 'migrations', f))
  const esperadas = archivos.filter((x) => x.slice(0, 14) <= TOPE_A1)
  const lista = cli(['migration', 'list', '--db-url', dbUrl, '--workdir', tmp])
  marca('E1', lista.status === 0, `supabase migration list: ${lista.status === 0 ? 'correcto' : 'falló (código ' + lista.status + ')'}`)
  const dry = cli(['db', 'push', '--db-url', dbUrl, '--workdir', tmp, '--skip-vault', '--dry-run', '--output-format', 'json'])
  const vistas = migracionesDelDryRun(dry.stdout)
  const exacto = vistas !== null && JSON.stringify(vistas) === JSON.stringify(esperadas)
  marca('E2', local ? null : dry.status === 0 && exacto, vistas === null
    ? `dry-run A1: no se pudo interpretar la salida de la CLI (código ${dry.status}); ${sanear(String(dry.stderr ?? '').split('\n').filter((l) => /error|failed/i.test(l))[0] ?? 'sin mensaje de error', dbUrl)}`
    : `dry-run A1: ${vistas.length} migraciones listadas${local ? ' (ensayo local: la base ya tiene historial)' : ` (esperadas ${esperadas.length}); coinciden exactamente con A1: ${exacto}`}`)
  const hayHistorial2 = q("select to_regclass('supabase_migrations.schema_migrations') is not null") === 't'
  marca('E3', hayHistorial2 === hayHistorial, `el dry-run y el listado no modificaron el historial (existía antes: ${hayHistorial}; después: ${hayHistorial2})`)
  if (!local) marca('E4', q("select count(*) from information_schema.tables where table_schema = 'public'") === '0', 'el dry-run no creó tablas de aplicación')
} finally { rmSync(tmp, { recursive: true, force: true }) }

const bloqueantesFallidos = resultados.filter((r) => r.bloqueante && r.ok === false)
mkdirSync('qa/staging', { recursive: true })
const salida = `qa/staging/p0-${new Date().toISOString().replace(/[:.]/g, '-')}.json`
const contrasena = (() => { try { return decodeURIComponent(new URL(dbUrl).password) } catch { return '' } })()
const informe = exigirSinSecretos(JSON.stringify({ fecha: new Date().toISOString(), destino: local ? 'local (ensayo)' : 'staging', proyecto: D.ref ?? null, commit: execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(), fallosBloqueantes: bloqueantesFallidos.length, resultados }, null, 2), local ? [] : [dbUrl, contrasena, process.env.STAGING_ANON_KEY])
writeFileSync(salida, informe)
console.log(`\n${bloqueantesFallidos.length === 0 ? '✔ P0 sin hallazgos bloqueantes' : `✘ ${bloqueantesFallidos.length} hallazgo(s) bloqueante(s): DETENER`} · detalle (sin secretos) en ${salida}`)
console.log('Este script es de solo lectura. No continúa a P1: requiere tu autorización expresa.')
process.exit(bloqueantesFallidos.length ? 1 : 0)

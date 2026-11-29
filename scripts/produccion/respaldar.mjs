// Respaldo COMPLETO y comprobado: (1) pg_dump de los esquemas de la aplicación y de la plataforma con datos; (2) todos los archivos de Storage,
// cada uno verificado por tamaño y MD5; (3) restauración del volcado en una base desechable local y comparación fila a fila con el origen.
// Solo lee del destino. El respaldo queda en %LOCALAPPDATA% (fuera del repositorio y de OneDrive). La base restaurada se conserva para el ensayo.
import { createHash } from 'node:crypto'
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve, sep } from 'node:path'
import { variablesPg } from '../lib/io-destino.mjs'
import { PRIVILEGIOS, carpetaRespaldos, columnasActuales, destino, diferencias, dk, historial, huella, manejarErrores, propietarios } from './lib.mjs'

const D = destino(); manejarErrores(D)
if (D.nombre === 'ensayo') { console.error('✘ El respaldo se toma del destino real o de staging.'); process.exit(2) }
const COPIA = 'gd_restauracion'
let fallos = 0
const marca = (ok, texto) => { if (!ok) fallos++; console.log(`${ok ? '✔' : '✘'} ${texto}`) }
const sello = new Date().toISOString().replace(/[:.]/g, '-')
const dir = join(carpetaRespaldos(D.nombre), sello)
mkdirSync(dir, { recursive: true })

const columnas = columnasActuales(D)
const antes = huella(D, columnas)
const esquemas = D.leer("select string_agg(nspname, ',' order by nspname) from pg_namespace where nspname in ('public', 'auth', 'storage', 'supabase_migrations') or nspname like 'respaldo\\_%'").split(',')
const conteos = (X) => Object.fromEntries(X.leer(`select string_agg(format('%s.%s=%s', n.nspname, c.relname, (xpath('/row/c/text()', query_to_xml(format('select count(*) c from %I.%I', n.nspname, c.relname), false, true, '')))[1]::text), ';' order by 1) from pg_class c join pg_namespace n on n.oid = c.relnamespace where c.relkind = 'r' and n.nspname in (${esquemas.map((e) => `'${e}'`).join(',')}) and has_table_privilege(c.oid, 'select')`).split(';').map((x) => x.split('=')))
const filasOrigen = conteos(D)

console.log(`Volcando ${esquemas.join(', ')}…`)
const r = dk(['pg_dump', '-Fc', ...esquemas.flatMap((e) => ['-n', e])], { pg: variablesPg(D.urlSql), binario: true })
if (r.status !== 0) { console.error(`✘ pg_dump falló: ${D.sanear(r.stderr.toString()).split('\n').slice(0, 3).join(' | ')}`); process.exit(1) }
const volcado = r.stdout
writeFileSync(join(dir, 'base.dump'), volcado)
marca(volcado.length > 10000, `volcado de la base: ${(volcado.length / 1048576).toFixed(2)} MB`)

// Archivos
const objetos = D.leer("select coalesce(json_agg(json_build_object('bucket', bucket_id, 'ruta', name, 'tam', (metadata ->> 'size')::bigint, 'etag', replace(coalesce(metadata ->> 'eTag', ''), chr(34), '')) order by bucket_id, name), '[]') from storage.objects")
const lista = JSON.parse(objetos)
const raiz = resolve(dir, 'storage')
let bien = 0
let ausentes = 0
const malos = []
for (const o of lista) {
  const archivo = resolve(raiz, o.bucket, ...o.ruta.split('/'))
  if (!archivo.startsWith(raiz + sep)) { malos.push(`ruta no segura en ${o.bucket}`); continue }
  const resp = await fetch(`${D.base}/storage/v1/object/${o.bucket}/${o.ruta.split('/').map(encodeURIComponent).join('/')}?cacheNonce=${crypto.randomUUID()}`, { headers: { apikey: D.secreta, Authorization: `Bearer ${D.secreta}` }, signal: AbortSignal.timeout(60000) })
  if (!resp.ok) {
    const motivo = (await resp.text()).slice(0, 100)
    console.log(`  ℹ no descargable: ${o.bucket} …${o.ruta.slice(-24)} · ${o.tam} bytes · ${motivo}`)
    // Con --aceptar-ausentes (decisión explícita) un archivo que el ORIGEN ya no tiene queda anotado y no invalida el respaldo.
    if (process.argv.includes('--aceptar-ausentes') && /NoSuchKey/.test(motivo)) { o.ausenteEnOrigen = true; ausentes++ } else malos.push(`descarga ${resp.status}`)
    continue
  }
  const b = Buffer.from(await resp.arrayBuffer())
  const md5 = createHash('md5').update(b).digest('hex')
  if (b.length !== o.tam || (o.etag && !o.etag.includes('-') && md5 !== o.etag)) { malos.push('tamaño o MD5 distinto'); continue }
  mkdirSync(dirname(archivo), { recursive: true })
  writeFileSync(archivo, b)
  o.sha256 = createHash('sha256').update(b).digest('hex')
  bien++
}
marca(bien + ausentes === lista.length, `archivos de Storage respaldados y verificados: ${bien} de ${lista.length}${ausentes ? ` · ${ausentes} ya no existían en el origen` : ''}${malos.length ? ` (${[...new Set(malos)].join('; ')})` : ''}`)
marca(diferencias(antes, huella(D, columnas)).length === 0, 'los datos no cambiaron mientras se respaldaba')

// Restauración comprobada
console.log('Restaurando en una base desechable local…')
const local = (bd, sql) => { const x = dk(['psql', '-U', 'supabase_admin', '-d', bd, '-v', 'ON_ERROR_STOP=1', '-q', '-tA', '-c', sql]); if (x.status !== 0) throw new Error(x.stderr.split('\n')[0]); return x.stdout.trim() }
local('postgres', `drop database if exists ${COPIA}`)
// La copia debe tener los mismos propietarios que el origen: de ellos dependen los permisos que usarán las migraciones en el ensayo.
const [duenoBd, duenoPublic] = propietarios(D).split('/')
local('postgres', `create database ${COPIA} template template0 owner "${duenoBd}"`)
const extensiones = D.leer("select string_agg(e.extname, ',') from pg_extension e join pg_namespace n on n.oid = e.extnamespace where n.nspname = 'extensions'").split(',').filter(Boolean)
local(COPIA, 'create schema extensions; drop schema public cascade; grant usage on schema extensions to public')
for (const x of new Set(['pgcrypto', 'uuid-ossp', ...extensiones])) {
  // Las que solo existen en la plataforma alojada se omiten: si el volcado las necesitara, la restauración informaría el error.
  try { local(COPIA, `create extension if not exists "${x}" schema extensions`) } catch { console.log(`ℹ extensión no disponible en local: ${x}`) }
}
local('postgres', `alter database ${COPIA} set search_path = "$user", public, extensions`)
if (!esquemas.includes('public')) throw new Error('falta public')
// El Postgres alojado añade al volcado un ajuste interno de columnas (pg_attver) que un Postgres estándar no admite: se omite al restaurar.
const texto = dk(['pg_restore', '-f', '-'], { input: volcado, binario: true })
if (texto.status !== 0) throw new Error('el volcado no se puede leer')
const guion = texto.stdout.toString('utf8').split('\n').filter((l) => !/^ALTER TABLE .* ALTER COLUMN .* SET \(pg_attver=\d+\);\r?$/.test(l)).join('\n')
const rest = dk(['psql', '-U', 'supabase_admin', '-d', COPIA, '-q'], { input: guion })
local(COPIA, `alter schema public owner to "${duenoPublic}"`)
const errores = String(rest.stderr ?? '').split('\n').filter((l) => /\bERROR:/.test(l))
writeFileSync(join(dir, 'restauracion.log'), String(rest.stderr ?? ''))
console.log(`ℹ errores al restaurar: ${errores.length}${errores.length ? ` (detalle en restauracion.log): ${[...new Set(errores.map((e) => e.replace(/^.*ERROR:\s*/, '')))].slice(0, 6).join(' | ')}` : ''}`)
const C = destino([`--ensayo=${COPIA}`])
const filasCopia = conteos(C)
const distintas = Object.entries(filasOrigen).filter(([t, n]) => filasCopia[t] !== n).map(([t]) => t).filter((t) => !/auth\.(sessions|refresh_tokens|audit_log_entries|flow_state|one_time_tokens|mfa_amr_claims)/.test(t))
marca(distintas.length === 0, `la copia restaurada tiene las mismas filas en ${Object.keys(filasOrigen).length} tablas${distintas.length ? ` · difieren: ${distintas.join(', ')}` : ''}`)
const dif = diferencias(antes, huella(C, columnas))
marca(dif.length === 0, `la copia restaurada es idéntica en contenido (${Object.keys(columnas).length} tablas por huella)${dif.length ? ` · difieren: ${dif.map((d) => d.tabla).join(', ')}` : ''}`)
const reglas = (X) => X.leer("select (select count(*) from pg_policies where schemaname in ('public','storage')) || '/' || (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public') || '/' || (select count(*) from pg_trigger where not tgisinternal and tgrelid::regclass::text in ('auth.users','storage.objects','expenses','funds'))")
marca(reglas(D) === reglas(C), `políticas/funciones/disparadores restaurados: ${reglas(C)} (origen ${reglas(D)})`)

const permisos = PRIVILEGIOS.filter(([, q]) => D.leer(q) !== C.leer(q)).map(([n]) => n)
marca(permisos.length === 0, `la copia tiene los mismos permisos que el origen para migrar${permisos.length ? `: difiere en ${permisos.join(', ')}` : ''}`)

writeFileSync(join(dir, 'manifiesto.json'), JSON.stringify({ fecha: new Date().toISOString(), destino: D.nombre, proyecto: D.ref, verificado: fallos === 0, historial: historial(D), esquemas, volcado: { bytes: volcado.length, sha256: createHash('sha256').update(volcado).digest('hex') }, archivos: lista, columnas, huella: antes, copia: COPIA, ensayo: null }, null, 2))
console.log(`\nRespaldo en ${dir}`)
console.log(fallos ? `✘ ${fallos} fallo(s): el respaldo NO se da por válido.` : '✔ Respaldo completo y recuperable.')
process.exit(fallos ? 1 : 0)

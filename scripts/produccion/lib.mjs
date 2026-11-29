// Utilidades del despliegue. Destino fail-closed: la referencia debe ser exactamente la autorizada para «produccion» o «staging» (ensayo).
// `--ensayo=gd_…` usa una base DESECHABLE local (copia restaurada) sin credenciales. Nunca la base de desarrollo `postgres`.
import { spawnSync } from 'node:child_process'
import { existsSync, readdirSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { psqlRemoto, psqlRemotoSoloLectura, sanear } from '../lib/io-destino.mjs'

export const REFS = { produccion: 'etdmfawgyavkfpulenpu', staging: 'livyghtwnlnbjbupxjrg' }
export const CONTENEDOR = process.env.SUPABASE_DB_CONTAINER ?? 'supabase_db_control-financero-deejota'
export const denegar = (m) => { console.error(`✘ DENEGADO: ${m}`); process.exit(2) }

export function destino(argv = process.argv.slice(2), env = process.env) {
  const ensayo = argv.find((a) => a.startsWith('--ensayo='))?.slice(9)
  if (ensayo !== undefined) {
    if (!/^gd_[a-z0-9_]{1,40}$/.test(ensayo)) denegar('el ensayo solo admite una base desechable «gd_…».')
    return crear({ nombre: 'ensayo', bd: ensayo, urlSql: `postgresql://postgres:postgres@127.0.0.1:5432/${ensayo}`, urlCli: `postgresql://postgres:postgres@127.0.0.1:54322/${ensayo}` })
  }
  const nombre = env.DESTINO, ref = env.DESTINO_REF, url = env.DESTINO_DB_URL ?? ''
  if (!REFS[nombre] || REFS[nombre] !== ref) denegar('destino o referencia no autorizados (usa ejecutar.ps1).')
  const u = new URL(url)
  if (decodeURIComponent(u.username) !== `postgres.${ref}` || !u.hostname.endsWith('.pooler.supabase.com')) denegar('la cadena de conexión no corresponde al proyecto.')
  return crear({ nombre, ref, urlSql: url, urlCli: url, base: `https://${ref}.supabase.co`, publica: env.DESTINO_PUBLICA, secreta: env.DESTINO_SECRETA })
}
function crear(o) {
  return { ...o, leer: (q) => psqlRemotoSoloLectura(o.urlSql, q), escribir: (q) => psqlRemoto(o.urlSql, q), sanear: (t) => sanear(t, o.urlSql) }
}
export function manejarErrores(D) {
  const m = (e) => { console.error(`✘ Error: ${D.sanear(e?.message ?? e).split('\n')[0]}`); process.exit(3) }
  process.on('uncaughtException', m); process.on('unhandledRejection', m)
}

/** Carpeta de respaldos FUERA del repositorio y de OneDrive. */
export const carpetaRespaldos = (nombre) => join(process.env.LOCALAPPDATA ?? homedir(), `deejota-${nombre}`, 'respaldos')
export function ultimoRespaldo(nombre) {
  const c = carpetaRespaldos(nombre)
  const l = existsSync(c) ? readdirSync(c).filter((d) => existsSync(join(c, d, 'manifiesto.json'))).sort() : []
  return l.length ? join(c, l.at(-1)) : null
}

/** Privilegios que necesitan las migraciones. Se consultan antes de aplicar nada: si falta alguno, no se intenta ni se eleva ningún permiso. */
export const PRIVILEGIOS = [
  ['crear objetos en public', "select has_schema_privilege(current_user, 'public', 'create')"],
  ['disparador sobre auth.users', "select has_table_privilege(current_user, 'auth.users', 'trigger')"],
  ['disparador sobre auth.identities', "select has_table_privilege(current_user, 'auth.identities', 'trigger')"],
  ['disparador sobre storage.objects', "select has_table_privilege(current_user, 'storage.objects', 'trigger')"],
  ['crear buckets de Storage', "select has_table_privilege(current_user, 'storage.buckets', 'insert')"],
]
export const propietarios = (D) => D.leer("select (select pg_get_userbyid(datdba) from pg_database where datname = current_database()) || '/' || (select pg_get_userbyid(nspowner) from pg_namespace where nspname = 'public')")

export const migraciones = () => readdirSync('supabase/migrations').filter((f) => f.endsWith('.sql')).sort()
export const version = (f) => f.slice(0, 14)
export function historial(D) {
  if (D.leer("select to_regclass('supabase_migrations.schema_migrations') is not null") !== 't') return []
  return D.leer("select coalesce(string_agg(version, ',' order by version), '') from supabase_migrations.schema_migrations").split(',').filter(Boolean)
}

// ── Huella de los datos: por tabla, número de filas y MD5 de las columnas que existían al tomarla (las columnas nuevas no la alteran).
const VOLATILES = new Set(['public.idempotency_requests', 'public.storage_cleanup_tasks', 'public.validation_attempts'])
const FIJAS = { 'auth.users': ['id', 'email', 'created_at'], 'auth.identities': ['id', 'user_id', 'provider'] }
const literal = (s) => `'${s.replace(/'/g, "''")}'`

export function columnasActuales(D) {
  const filas = D.leer("select c.table_schema || '.' || c.table_name || '|' || string_agg(c.column_name, ',' order by c.column_name) from information_schema.columns c join information_schema.tables t using (table_schema, table_name) where t.table_type = 'BASE TABLE' and c.table_schema = 'public' group by c.table_schema, c.table_name order by 1")
  const m = {}
  for (const l of filas.split('\n').filter(Boolean)) {
    const [t, cols] = l.split('|')
    if (!VOLATILES.has(t)) m[t] = cols.split(',').filter((c) => !(t === 'public.profiles' && c === 'updated_at'))
  }
  return { ...m, ...FIJAS, 'storage.objects': ['bucket_id', 'id', 'name'] }
}
export function huella(D, columnas) {
  const r = {}
  for (const [tabla, cols] of Object.entries(columnas)) {
    if (D.leer(`select to_regclass(${literal(tabla)}) is not null`) !== 't') { r[tabla] = { filas: -1, md5: 'no existe' }; continue }
    const extra = tabla === 'storage.objects' ? " || '{' || coalesce(t.metadata ->> 'size', '') || coalesce(t.metadata ->> 'eTag', '') || '}'" : ''
    const [filas, md5] = D.leer(`select count(*)::text || '|' || coalesce(md5(string_agg(q.r, chr(10) order by q.r collate "C")), '-') from (select (select jsonb_object_agg(k, to_jsonb(t) -> k) from unnest(array[${cols.map(literal).join(',')}]) k)::text${extra} as r from ${tabla} t) q`).split('|')
    r[tabla] = { filas: Number(filas), md5 }
  }
  return r
}
export const diferencias = (antes, despues) => Object.keys(antes).filter((t) => antes[t].filas !== despues[t]?.filas || antes[t].md5 !== despues[t]?.md5)
  .map((t) => ({ tabla: t, antes: antes[t].filas, despues: despues[t]?.filas ?? -1 }))

export const dk = (args, o = {}) => spawnSync('docker', ['exec', ...(o.input !== undefined ? ['-i'] : []), ...Object.keys(o.pg ?? {}).flatMap((k) => ['-e', k]), CONTENEDOR, ...args], { input: o.input, env: { ...process.env, ...(o.pg ?? {}) }, maxBuffer: 1 << 30, encoding: o.binario ? 'buffer' : 'utf8' })

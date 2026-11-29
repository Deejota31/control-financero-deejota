// Ensayo completo del aplicador de lotes en bases DESECHABLES locales (copia de los esquemas de plataforma, sin datos). Uso: npm run staging:lotes
// Simula la terminal de una persona (sin detección de agente en la CLI). No toca la base de desarrollo `postgres` ni ningún remoto.
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { exigirCliAplicar, resolverObjetivo } from './lib/objetivo.mjs'
import { ErrorDeGuardia, REF_PRODUCCION } from './lib/guardia.mjs'

const C = process.env.SUPABASE_DB_CONTAINER ?? 'supabase_db_control-financero-deejota'
const dk = (args, input) => spawnSync('docker', ['exec', ...(input !== undefined ? ['-i'] : []), C, ...args], { encoding: 'utf8', input, maxBuffer: 1 << 28 })
const sql = (bd, q) => { const r = dk(['psql', '-U', 'postgres', '-d', bd, '-v', 'ON_ERROR_STOP=1', '-q', '-tA', '-c', q]); if (r.status !== 0) throw new Error(r.stderr); return r.stdout.trim() }
const plataforma = execFileSync('docker', ['exec', C, 'pg_dump', '-U', 'postgres', '-d', 'postgres', '-s', '-n', 'auth', '-n', 'storage', '-n', 'extensions', '-n', 'realtime', '-n', 'vault'], { encoding: 'utf8', maxBuffer: 1 << 28 })
const creadas = []
export function crearBase(bd) {
  sql('postgres', `drop database if exists ${bd}`); sql('postgres', `create database ${bd} template template0`); creadas.push(bd)
  dk(['psql', '-U', 'postgres', '-d', bd, '-q'], plataforma)
  sql(bd, "do $do$ declare r record; begin for r in select policyname from pg_policies where schemaname = 'storage' and tablename = 'objects' loop execute format('drop policy %I on storage.objects', r.policyname); end loop; drop trigger if exists identities_correo_verificado on auth.identities; drop trigger if exists storage_objects_reserva_ruta on storage.objects; end $do$")
  sql(bd, 'alter default privileges for role postgres in schema public grant all on tables to anon, authenticated, service_role; alter default privileges for role postgres in schema public grant execute on functions to anon, authenticated, service_role; alter default privileges for role postgres in schema public grant all on sequences to anon, authenticated, service_role; grant usage on schema public to anon, authenticated, service_role')
}
const sinAgente = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/claude|agent|^CI$|codex|cursor/i.test(k)))
const aplicar = (args, env = sinAgente) => { const r = spawnSync(process.execPath, ['scripts/staging/aplicar-lotes.mjs', ...args], { encoding: 'utf8', env, timeout: 400000 }); return { codigo: r.status, salida: `${r.stdout}${r.stderr}` } }
const historial = (bd) => Number(sql(bd, "select case when to_regclass('supabase_migrations.schema_migrations') is null then 0 else (xpath('/row/c/text()', query_to_xml('select count(*) c from supabase_migrations.schema_migrations', false, true, '')))[1]::text::int end"))
let n = 0
const prueba = (nombre, fn) => { try { fn() } catch (e) { console.log(`✘ ${nombre}\n${e.message}`); throw e } n++; console.log(`✔ ${nombre}`) }

try {
  prueba('la guardia deniega: sin variables, producción, otro proyecto, base de ensayo no desechable', () => {
    assert.equal(aplicar([]).codigo, 2)
    const base = (ref) => ({ ...sinAgente, STAGING_API_URL: `https://${ref}.supabase.co`, STAGING_ANON_KEY: 'a', STAGING_SERVICE_KEY: 's', STAGING_DB_URL: `postgresql://postgres.${ref}:x@h.pooler.supabase.com:5432/postgres`, STAGING_REF: ref, CONFIRMO_STAGING: 'si-es-staging' })
    for (const ref of [REF_PRODUCCION, 'zzzzzzzzzzzzzzzzzzzz']) assert.equal(aplicar([], base(ref)).codigo, 2, ref)
    assert.throws(() => resolverObjetivo(['--ensayo=postgres']), ErrorDeGuardia)
    assert.equal(aplicar(['--ensayo=postgres']).codigo, 2)
  })
  prueba('la CLI solo admite db push explícito, en seco o aplicando', () => {
    const U = ['--db-url', 'x', '--workdir', 'd']
    assert.doesNotThrow(() => exigirCliAplicar(['db', 'push', ...U, '--dry-run']))
    assert.doesNotThrow(() => exigirCliAplicar(['db', 'push', ...U, '--yes']))
    for (const a of [['db', 'push', ...U], ['db', 'push', ...U, '--yes', '--dry-run'], ['db', 'push', ...U, '--yes', '--linked'], ['db', 'push', ...U, '--yes', '--include-all'], ['db', 'push', '--yes', '--workdir', 'd'], ['db', 'reset', ...U, '--yes'], ['migration', 'repair', ...U, '--yes']]) assert.throws(() => exigirCliAplicar(a), ErrorDeGuardia, a.join(' '))
  })
  prueba('base limpia: aplica las migraciones por lotes, pasa los postchecks y la huella coincide; repetir no hace nada', () => {
    crearBase('gd_lotes_ok')
    const r = aplicar(['--ensayo=gd_lotes_ok'])
    assert.equal(r.codigo, 0, r.salida.slice(-2500))
    assert.match(r.salida, /huella del esquema idéntica/)
    const total = historial('gd_lotes_ok'); assert.ok(total >= 36)
    const r2 = aplicar(['--ensayo=gd_lotes_ok']); assert.equal(r2.codigo, 0, r2.salida.slice(-1500)); assert.ok(!/== Lote/.test(r2.salida)); assert.equal(historial('gd_lotes_ok'), total)
  })
  prueba('fallo en la migración 8: quedan 1–7, se informa, no se revierte; al corregir la causa se reanuda desde ahí', () => {
    crearBase('gd_lotes_f8')
    sql('gd_lotes_f8', "create policy comprobantes_select on storage.objects for select to authenticated using (false)")
    const r = aplicar(['--ensayo=gd_lotes_f8'])
    assert.equal(r.codigo, 1, r.salida.slice(-1500))
    assert.match(r.salida, /20261026000006_storage_y_alta/)
    assert.match(r.salida, /aplicadas: 7/)
    assert.equal(historial('gd_lotes_f8'), 7)
    assert.ok(!r.salida.includes('postgres:postgres@'), 'no imprime la cadena de conexión')
    sql('gd_lotes_f8', 'drop policy comprobantes_select on storage.objects')
    const r2 = aplicar(['--ensayo=gd_lotes_f8', '--hasta=A1']); assert.equal(r2.codigo, 0, r2.salida.slice(-1500)); assert.equal(historial('gd_lotes_f8'), 8)
  })
  prueba('fallo en la migración 1: no queda nada aplicado', () => {
    crearBase('gd_lotes_f1')
    sql('gd_lotes_f1', 'create type public.households as (a int)')
    const r = aplicar(['--ensayo=gd_lotes_f1'])
    assert.equal(r.codigo, 1, r.salida.slice(-1500)); assert.equal(historial('gd_lotes_f1'), 0)
  })
  prueba('se niega con base no vacía sin historial y con un historial que no es prefijo del repositorio', () => {
    crearBase('gd_lotes_no')
    sql('gd_lotes_no', 'create table public.ajena (a int)')
    const r = aplicar(['--ensayo=gd_lotes_no']); assert.equal(r.codigo, 1); assert.match(r.salida, /no está vacía/)
    sql('gd_lotes_no', "drop table public.ajena; create schema supabase_migrations; create table supabase_migrations.schema_migrations (version text primary key, statements text[], name text); insert into supabase_migrations.schema_migrations(version) values ('20200101000000')")
    const r2 = aplicar(['--ensayo=gd_lotes_no']); assert.equal(r2.codigo, 1); assert.match(r2.salida, /no es un prefijo/); assert.equal(sql('gd_lotes_no', "select count(*) from information_schema.tables where table_schema='public'"), '0')
  })
  console.log(`\n${n} pruebas del aplicador de lotes superadas.`)
} finally {
  for (const bd of creadas) sql('postgres', `drop database if exists ${bd}`)
}

// Regenera supabase/staging/referencia_esquema.json instalando TODAS las migraciones desde cero en una base desechable local («gd_huella_tmp»).
// Uso (tras añadir migraciones y pasar sus pruebas): node scripts/staging/generar-huella.mjs   ·   No toca la base de desarrollo ni ningún remoto.
import { execFileSync, spawnSync } from 'node:child_process'
import { readFileSync, readdirSync, writeFileSync } from 'node:fs'

const C = process.env.SUPABASE_DB_CONTAINER ?? 'supabase_db_control-financero-deejota'
const BD = 'gd_huella_tmp'
const dk = (args, input) => spawnSync('docker', ['exec', ...(input !== undefined ? ['-i'] : []), C, ...args], { encoding: 'utf8', input, maxBuffer: 1 << 28 })
const sql = (bd, texto) => { const r = dk(['psql', '-U', 'postgres', '-d', bd, '-v', 'ON_ERROR_STOP=1', '-q', '-tA', '-f', '-'], texto); if (r.status !== 0) throw new Error(r.stderr.split('\n')[0]); return r.stdout.trim() }

try {
  sql('postgres', `drop database if exists ${BD};\ncreate database ${BD} template template0;`)
  dk(['psql', '-U', 'postgres', '-d', BD, '-q'], execFileSync('docker', ['exec', C, 'pg_dump', '-U', 'postgres', '-d', 'postgres', '-s', '-n', 'auth', '-n', 'storage', '-n', 'extensions', '-n', 'realtime', '-n', 'vault'], { encoding: 'utf8', maxBuffer: 1 << 28 }))
  sql(BD, `do $do$ declare r record; begin for r in select policyname from pg_policies where schemaname = 'storage' and tablename = 'objects' loop execute format('drop policy %I on storage.objects', r.policyname); end loop; drop trigger if exists identities_correo_verificado on auth.identities; drop trigger if exists storage_objects_reserva_ruta on storage.objects; end $do$;
    alter default privileges for role postgres in schema public grant all on tables to anon, authenticated, service_role;
    alter default privileges for role postgres in schema public grant execute on functions to anon, authenticated, service_role;
    alter default privileges for role postgres in schema public grant all on sequences to anon, authenticated, service_role;
    grant usage on schema public to anon, authenticated, service_role;`)
  const migraciones = readdirSync('supabase/migrations').filter((f) => f.endsWith('.sql')).sort()
  for (const m of migraciones) sql(BD, readFileSync(`supabase/migrations/${m}`, 'utf8'))
  const huella = sql(BD, readFileSync('supabase/staging/02_huella_esquema.sql', 'utf8')).split('\n').map((l) => l.split('|')).map(([, nombre, cuantos, md5]) => ({ nombre, cuantos: Number(cuantos), md5: md5 ?? '' }))
  writeFileSync('supabase/staging/referencia_esquema.json', `${JSON.stringify({ descripcion: `Huella tras las ${migraciones.length} migraciones (instalación desde cero). Se regenera con scripts/staging/generar-huella.mjs.`, huella }, null, 2)}\n`)
  console.log(`✔ referencia regenerada con ${migraciones.length} migraciones: ${huella.map((h) => `${h.nombre}=${h.cuantos}`).join(' · ')}`)
} finally {
  sql('postgres', `drop database if exists ${BD};`)
}

// Prueba de ACTUALIZACIÓN: parte del esquema anterior (hasta la última migración de fondos multimoneda, 20261119000005), carga datos de prueba representativos
// (usuarios, hogares, gastos, fondos, imputaciones, eventos y comprobantes adjuntos), aplica las migraciones de los Gates 1 y 2 y comprueba que todo se conserva.
// Uso: node scripts/verificar-actualizacion.mjs        (requiere Supabase local iniciado)
// Seguridad: crea y borra SOLO la base `gd_actualizacion_tmp` dentro del contenedor local. No toca la base `postgres` ni ningún proyecto remoto.
import { spawnSync } from 'node:child_process'
import { readdirSync, readFileSync } from 'node:fs'

const CONTENEDOR = process.env.SUPABASE_DB_CONTAINER ?? 'supabase_db_control-financero-deejota'
const BD = 'gd_actualizacion_tmp'
const ULTIMA_ANTERIOR = '20261119000005'
const docker = (args, input) => spawnSync('docker', ['exec', ...(input !== undefined ? ['-i'] : []), CONTENEDOR, ...args], { encoding: 'utf8', input, maxBuffer: 1 << 28 })
const psql = (bd, sql, input) => docker(['psql', '-U', 'postgres', '-d', bd, '-v', 'ON_ERROR_STOP=1', '-q', '-tA', ...(sql ? ['-c', sql] : [])], input)
const q = (sql) => (psql(BD, sql).stdout ?? '').trim()
const fallos = []
const paso = (nombre, ok, detalle = '') => { console.log(`${ok ? '✔' : '✘'} ${nombre}${detalle ? ` — ${detalle}` : ''}`); if (!ok) fallos.push(nombre) }

if (docker(['true']).status !== 0) { console.error('No se pudo usar el contenedor local.'); process.exit(2) }

// Huella de los datos que NO deben cambiar (tablas financieras y de identidad), ordenadas por clave para que sea estable
const TABLAS = ['households', 'household_members', 'ambitos', 'categorias', 'subcategorias', 'medios_pago', 'budget_periods', 'funds', 'fund_period_budgets', 'expenses', 'expense_fund_allocations', 'events', 'event_items', 'event_commitments', 'expense_templates', 'audit_logs']
const huella = () => Object.fromEntries(TABLAS.map((t) => [t, q(`select count(*) || ':' || coalesce(md5(string_agg(to_jsonb(x)::text, '|' order by to_jsonb(x)::text)), '-') from public.${t} x`)]))

try {
  psql('postgres', `drop database if exists ${BD}`)
  psql('postgres', `create database ${BD} template template0`)
  const plataforma = docker(['pg_dump', '-U', 'postgres', '-d', 'postgres', '-s', '-n', 'auth', '-n', 'storage', '-n', 'extensions', '-n', 'realtime', '-n', 'vault']).stdout
  docker(['psql', '-U', 'postgres', '-d', BD, '-q'], plataforma)
  psql(BD, `do $do$ declare r record; begin
      for r in select policyname from pg_policies where schemaname = 'storage' and tablename = 'objects' loop execute format('drop policy %I on storage.objects', r.policyname); end loop;
      drop trigger if exists identities_correo_verificado on auth.identities;
      drop trigger if exists storage_objects_reserva_ruta on storage.objects;
    end $do$;
    alter default privileges for role postgres in schema public grant all on tables to anon, authenticated, service_role;
    alter default privileges for role postgres in schema public grant execute on functions to anon, authenticated, service_role;
    alter default privileges for role postgres in schema public grant all on sequences to anon, authenticated, service_role;
    grant usage on schema public to anon, authenticated, service_role;
    create extension if not exists pgtap with schema extensions;
    create extension if not exists pgcrypto with schema extensions`)
  psql('postgres', `alter database ${BD} set search_path = "$user", public, extensions`)

  const todas = readdirSync('supabase/migrations').filter((f) => f.endsWith('.sql')).sort()
  const previas = todas.filter((f) => f.slice(0, 14) <= ULTIMA_ANTERIOR)
  const nuevas = todas.filter((f) => f.slice(0, 14) > ULTIMA_ANTERIOR)
  for (const m of previas) { const r = psql(BD, null, readFileSync(`supabase/migrations/${m}`, 'utf8')); if (r.status !== 0) throw new Error(`esquema anterior: ${m}: ${(r.stderr || '').split('\n')[0]}`) }
  paso(`esquema anterior instalado (${previas.length} migraciones, hasta ${ULTIMA_ANTERIOR})`, true)
  paso(`migraciones a probar: ${nuevas.join(', ')}`, nuevas.length === 8)

  // Datos representativos con las fixtures de pruebas (la línea que marca el onboarding no existe en el esquema anterior)
  const fixtures = readFileSync('supabase/fixtures/e2e.sql', 'utf8')
  const lineaNueva = "update public.profiles set display_name = p_nombre, onboarding_status = 'completed', onboarding_step = 10, onboarding_completed_at = now(), tour_status = 'skipped' where user_id = p_uid;"
  if (!fixtures.includes(lineaNueva)) throw new Error('la fixture cambió: actualizar este script')
  const r0 = psql(BD, null, fixtures.split(lineaNueva).join('update public.profiles set display_name = p_nombre where user_id = p_uid;'))
  if (r0.status !== 0) throw new Error('fixtures: ' + r0.stderr)
  for (const [uid, mail, nombre] of [['a1111111-1111-1111-1111-111111111111', 'a@actualizacion.test', 'Hogar A'], ['b2222222-2222-2222-2222-222222222222', 'b@actualizacion.test', 'Hogar B']]) {
    const r = psql(BD, `select public.dev_seed_user('${uid}', '${mail}', 'Clave-Actualizacion-1', '${nombre}')`)
    if (r.status !== 0) throw new Error('siembra: ' + r.stderr)
  }
  // Comprobantes históricos: objetos de Storage adjuntos a gastos (como existían antes de la validación), uno por hogar y un gasto sin adjunto
  const r1 = psql(BD, `do $do$ declare h record; g record; n int := 0; begin
      for h in select id from public.households loop
        select id into g from public.expenses where household_id = h.id order by id limit 1;
        insert into storage.objects (id, bucket_id, name, version, metadata)
          values (gen_random_uuid(), 'comprobantes', h.id || '/' || g.id || '/historico.pdf', 'v1', '{"eTag":"\\"abc123\\"","size":38,"mimetype":"application/pdf"}'::jsonb);
        update public.expenses set receipt_path = h.id || '/' || g.id || '/historico.pdf' where id = g.id;
        n := n + 1;
      end loop;
    end $do$`)
  if (r1.status !== 0) throw new Error('comprobantes: ' + r1.stderr)

  // Un evento con concepto y compromiso por hogar
  const r2 = psql(BD, `do $do$ declare h record; e uuid; begin
      for h in select id, created_by from public.households loop
        insert into public.events(household_id, user_id, name, target_date, budget) values (h.id, h.created_by, 'Evento de prueba', current_date + 30, 500) returning id into e;
        insert into public.event_items(event_id, household_id, name, planned_amount) values (e, h.id, 'Concepto', 100);
        insert into public.event_commitments(event_id, household_id, name, contracted_amount) values (e, h.id, 'Compromiso', 100);
      end loop;
    end $do$`)
  if (r2.status !== 0) throw new Error('eventos: ' + r2.stderr)
  const antes = huella()
  const usuariosAntes = q('select count(*) from auth.users'), perfilesAntes = q('select count(*) from public.profiles')
  const recibosAntes = q('select count(*) from public.expenses where receipt_path is not null')
  paso('datos representativos cargados', Number(usuariosAntes) === 2 && Number(recibosAntes) === 2 && Number(antes.expenses.split(':')[0]) > 5 && Number(antes.expense_fund_allocations.split(':')[0]) > 5 && antes.events.startsWith('2:'), `usuarios ${usuariosAntes}, gastos ${antes.expenses.split(':')[0]}, imputaciones ${antes.expense_fund_allocations.split(':')[0]}, fondos ${antes.funds.split(':')[0]}, eventos ${antes.events.split(':')[0]}, comprobantes ${recibosAntes}`)

  // Actualización
  for (const m of nuevas) { const r = psql(BD, null, readFileSync(`supabase/migrations/${m}`, 'utf8')); paso(`migración ${m} aplicada sobre datos existentes`, r.status === 0, r.status === 0 ? '' : (r.stderr || '').split('\n')[0]); if (r.status !== 0) throw new Error('actualización detenida') }

  const despues = huella()
  for (const t of TABLAS) paso(`conserva ${t} (${antes[t].split(':')[0]} filas, huella idéntica)`, antes[t] === despues[t], antes[t] === despues[t] ? '' : `${antes[t]} → ${despues[t]}`)
  paso('conserva usuarios y perfiles', q('select count(*) from auth.users') === usuariosAntes && q('select count(*) from public.profiles') === perfilesAntes)
  paso('no se crearon hogares adicionales', q('select count(*) from public.households') === '2' && q('select count(*) from public.household_members') === '2')
  paso('las cuentas existentes quedan con el onboarding COMPLETADO y el tour omitido (no se les impone nada)', q("select count(*) from public.profiles where onboarding_status = 'completed' and tour_status = 'skipped' and onboarding_completed_at is not null") === '2')
  paso('los comprobantes adjuntos siguen apuntando a su archivo', q('select count(*) from public.expenses where receipt_path is not null') === recibosAntes)
  paso('cada comprobante histórico quedó identificado por objeto (legacy_receipts)', q('select count(*) from public.legacy_receipts l join storage.objects o on o.id = l.object_id') === '2' && q("select count(*) from public.legacy_receipts where review_status = 'pending_review'") === '2')
  paso('la ruta de cada histórico quedó reservada', q("select count(*) from public.path_reservations where reason = 'legacy'") === '2')
  paso('los históricos siguen disponibles (mismo objeto)', q("select count(*) from public.legacy_receipts l where public.objeto_validado('comprobantes', l.path)") === '2')
  paso('no se eliminó ningún objeto de Storage', q('select count(*) from storage.objects') === '2')
  // Una cuenta creada DESPUÉS de la actualización sí pasa por el onboarding, con un solo hogar/perfil
  psql(BD, `insert into auth.users(instance_id,id,aud,role,email,raw_app_meta_data) values ('00000000-0000-0000-0000-000000000000','c3333333-3333-3333-3333-333333333333','authenticated','authenticated','c@actualizacion.test','{"provider":"email"}')`)
  paso('una cuenta nueva empieza con el onboarding pendiente y un solo hogar', q("select onboarding_status from public.profiles where user_id = 'c3333333-3333-3333-3333-333333333333'") === 'pending' && q("select count(*) from public.households where created_by = 'c3333333-3333-3333-3333-333333333333'") === '1')
  // Las pruebas SQL del repositorio también pasan sobre el esquema actualizado (sin las que crean sus propios usuarios fijos)
  let ok = 0, mal = 0
  for (const t of readdirSync('supabase/tests').filter((f) => f.endsWith('.sql')).sort()) {
    const r = psql(BD, null, readFileSync(`supabase/tests/${t}`, 'utf8'))
    const salida = `${r.stdout}${r.stderr}`
    ok += (salida.match(/^ok /gm) ?? []).length
    mal += (salida.match(/^not ok |ERROR/gm) ?? []).length
    const primera = salida.split(String.fromCharCode(10)).find((l) => /^not ok |ERROR/.test(l))
    if (primera) console.log(`  ✘ ${t}: ${primera}`)
  }
  paso('las pruebas pgTAP del repositorio pasan sobre el esquema actualizado', mal === 0 && ok > 600, `${ok} correctas, ${mal} fallidas`)
} catch (e) {
  paso('ejecución sin errores', false, String(e.message).split('\n')[0])
} finally {
  psql('postgres', `drop database if exists ${BD}`)
}
console.log(fallos.length ? `\n✘ ${fallos.length} verificaciones fallaron` : '\n✔ Actualización desde el esquema anterior verificada')
process.exit(fallos.length ? 1 : 0)

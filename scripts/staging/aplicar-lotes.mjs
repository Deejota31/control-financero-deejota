// Aplica las migraciones a staging POR LOTES, con comprobaciones antes y después de cada uno. Uso:
//   node scripts/staging/aplicar-lotes.mjs [--hasta=A1|A2|B|C|D|E|F|G]      (staging; variables vía con-credenciales.ps1)
//   node scripts/staging/aplicar-lotes.mjs --ensayo=gd_nombre               (base desechable local)
// Se detiene al primer fallo, NO reintenta, NO revierte, NO repara el historial. Se puede volver a ejecutar: continúa desde lo que
// realmente quedó aplicado, siempre que el historial sea un prefijo exacto de las migraciones del repositorio.
import { execFileSync } from 'node:child_process'
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { cli, resolverObjetivo } from './lib/objetivo.mjs'
import { exigirSinSecretos, migracionesDelDryRun } from './lib/solo-lectura.mjs'
import { ErrorDeGuardia } from './lib/guardia.mjs'

let O
try { O = resolverObjetivo(process.argv.slice(2)) } catch (e) {
  if (e instanceof ErrorDeGuardia) { console.error(`✘ DENEGADO: ${e.message}`); process.exit(2) }
  throw e
}
const manejar = (e) => { console.error(`✘ Error: ${O.sanear(e?.message ?? e).split('\n')[0]}`); process.exit(3) }
process.on('uncaughtException', manejar); process.on('unhandledRejection', manejar)

const LOTES = [['A1', '20261026000006'], ['A2', '20261118000001'], ['B', '20261119000005'], ['C', '20261120000001'], ['D', '20261120000002'], ['E', '20261120000003'], ['F', '20261120000004'], ['G', '99999999999999']]
const hasta = process.argv.find((a) => a.startsWith('--hasta='))?.slice(8) ?? 'G'
if (!LOTES.some(([n]) => n === hasta)) { console.error('✘ Lote desconocido.'); process.exit(2) }

const archivos = readdirSync('supabase/migrations').filter((f) => f.endsWith('.sql')).sort()
const version = (f) => f.slice(0, 14)
const informe = { fecha: new Date().toISOString(), destino: O.ensayo ? 'ensayo local' : 'staging', proyecto: O.ref, commit: execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(), lotes: [], estado: 'en curso' }
const guardar = () => {
  mkdirSync('qa/staging', { recursive: true })
  const texto = exigirSinSecretos(JSON.stringify(informe, null, 2), O.ensayo ? [] : [O.urlSql, O.servicio, O.anon])
  writeFileSync(`qa/staging/lotes-${O.ensayo ? 'ensayo-' : ''}${informe.fecha.replace(/[:.]/g, '-')}.json`, texto)
}
const parar = (motivo) => { informe.estado = `DETENIDO: ${motivo}`; informe.aplicadas = historial(); guardar(); console.error(`\n✘ DETENIDO: ${motivo}\n  Migraciones realmente aplicadas: ${informe.aplicadas.length}${informe.aplicadas.length ? ` (hasta ${informe.aplicadas.at(-1)})` : ''}. No se reintenta ni se revierte.`); process.exit(1) }

function historial() {
  if (O.leer("select to_regclass('supabase_migrations.schema_migrations') is not null") !== 't') return []
  return O.leer("select coalesce(string_agg(version, ',' order by version), '') from supabase_migrations.schema_migrations").split(',').filter(Boolean)
}
const cierto = (consulta) => O.leer(consulta) === 't'
const cero = (consulta) => O.leer(consulta) === '0'

const SEGURIDAD = [
  ['todas las tablas de public tienen RLS', "select count(*) from pg_tables where schemaname = 'public' and not rowsecurity", cero],
  ['toda función SECURITY DEFINER fija su search_path', "select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.prosecdef and not exists (select 1 from unnest(coalesce(p.proconfig, '{}')) c where c like 'search_path=%')", cero],
  ['ningún bucket es público', 'select count(*) from storage.buckets where public', cero],
]
const disparador = (tabla, nombre) => `select exists (select 1 from pg_trigger where tgrelid = '${tabla}'::regclass and tgname = '${nombre}' and tgenabled = 'O')`
const POSTCHECKS = {
  A1: [['disparador on_auth_user_created en auth.users', disparador('auth.users', 'on_auth_user_created'), cierto],
    ['bucket comprobantes privado de 5 MiB', "select exists (select 1 from storage.buckets where id = 'comprobantes' and not public and file_size_limit = 5242880)", cierto],
    // La de UPDATE existe solo hasta el lote D (que la elimina): aquí se exigen las tres permanentes.
    ['políticas de lectura, subida y borrado de comprobantes', "select count(*) = 3 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname in ('comprobantes_select', 'comprobantes_insert', 'comprobantes_delete')", cierto]],
  A2: [['tablas de eventos y descripciones creadas', "select to_regclass('public.events') is not null", cierto]],
  B: [['fondos multimoneda: columnas y tabla', "select to_regclass('public.expense_uncovered') is not null and exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'funds' and column_name = 'currency')", cierto]],
  C: [['anon sin privilegios sobre tablas de public', "select count(*) from information_schema.role_table_grants where table_schema = 'public' and grantee = 'anon'", cero]],
  D: [['disparador de reserva de rutas en storage.objects', disparador('storage.objects', 'storage_objects_reserva_ruta'), cierto],
    ['sin política de UPDATE sobre comprobantes', "select count(*) from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'comprobantes_update'", cero],
    ['disparador de comprobante validado en expenses', disparador('public.expenses', 'expenses_comprobante_validado'), cierto]],
  E: [['disparador de identidad verificada en auth.identities', disparador('auth.identities', 'identities_correo_verificado'), cierto],
    ['gancho before_user_created existe', "select to_regprocedure('public.hook_before_user_created(jsonb)') is not null", cierto],
    ['bucket avatares privado', "select exists (select 1 from storage.buckets where id = 'avatares' and not public)", cierto],
    ['sin documentos legales ni consentimientos', 'select (select count(*) from public.legal_documents) + (select count(*) from public.user_consents)', cero]],
  F: [['intentos de validación sin privilegios de cliente', "select not has_table_privilege('authenticated', 'public.validation_attempts', 'select') and not has_table_privilege('anon', 'public.validation_attempts', 'select')", cierto],
    ['decisión del límite solo para service_role', "select has_function_privilege('service_role', 'public.registrar_intento_validacion(uuid,text,int,int)', 'execute') and not has_function_privilege('authenticated', 'public.registrar_intento_validacion(uuid,text,int,int)', 'execute')", cierto]],
  G: [['terminar el onboarding exige aceptar los documentos publicados', "select pg_get_functiondef('public.finish_onboarding()'::regprocedure) like '%legal_documents%'", cierto],
    ['eliminación de cuenta deshabilitada y sin plazos de retención', "select not (select eliminacion_habilitada from public.ajustes_privacidad) and (select count(*) from public.politica_retencion where dias is not null) = 0", cierto],
    ['funciones de eliminación, retención y cuarentena solo para service_role', "select bool_and(has_function_privilege('service_role', f, 'execute') and not has_function_privilege('authenticated', f, 'execute') and not has_function_privilege('anon', f, 'execute')) from unnest(array['public.iniciar_eliminacion_cuenta(uuid)', 'public.purgar_datos_cuenta(uuid)', 'public.finalizar_eliminacion_cuenta(uuid)', 'public.aplicar_retencion(boolean)', 'public.listar_cuarentena_pendiente()']) f", cierto],
    ['constancias y ajustes sin privilegios de cliente', "select not has_table_privilege('authenticated', 'public.account_deletions', 'select') and not has_table_privilege('authenticated', 'public.ajustes_privacidad', 'update')", cierto]],
}

console.log(`Destino: ${informe.destino}${O.ref ? ` (${O.ref})` : ''} · hasta el lote ${hasta}`)
const versionCli = execFileSync(process.execPath, ['node_modules/supabase/dist/supabase.js', '--version'], { encoding: 'utf8' }).trim().split('\n')[0]
if (versionCli !== '2.122.0') parar(`la CLI es ${versionCli}; el método se validó con 2.122.0`)
const sucio = execFileSync('git', ['status', '--porcelain', '--', 'supabase/migrations'], { encoding: 'utf8' }).trim()
if (sucio) parar(`hay migraciones sin commitear: ${sucio}`)

// Prefijo exacto: lo aplicado debe ser el principio de lo que hay en el repositorio.
const prefijo = (h) => h.every((v, i) => v === version(archivos[i] ?? ''))
let aplicadas = historial()
if (!prefijo(aplicadas)) parar('el historial remoto no es un prefijo de las migraciones del repositorio')
if (aplicadas.length === 0) {
  const vacio = O.leer("select (select count(*) from auth.users) || '|' || (select count(*) from information_schema.tables where table_schema = 'public') || '|' || (select count(*) from storage.objects) || '|' || (select count(*) from storage.buckets)")
  if (vacio !== '0|0|0|0') parar(`sin historial pero la base no está vacía (usuarios|tablas|objetos|buckets = ${vacio})`)
}
// Permisos de plataforma (solo lectura; si falta alguno no se intenta nada ni se elevan permisos)
for (const [nombre, consulta] of [
  ['crear objetos en public', "select has_schema_privilege(current_user, 'public', 'create')"],
  ['disparador sobre auth.users', "select has_table_privilege(current_user, 'auth.users', 'trigger')"],
  ['disparador sobre auth.identities', "select has_table_privilege(current_user, 'auth.identities', 'trigger')"],
  ['disparador sobre storage.objects', "select has_table_privilege(current_user, 'storage.objects', 'trigger')"],
  ['crear buckets de Storage', "select has_table_privilege(current_user, 'storage.buckets', 'insert')"],
]) {
  if (!cierto(consulta)) parar(`falta el privilegio: ${nombre}`)
  console.log(`✔ privilegio: ${nombre}`)
}

let anterior = '0'
for (const [lote, tope] of LOTES) {
  const delLote = archivos.filter((f) => version(f) > anterior && version(f) <= tope)
  anterior = tope
  const pendientes = delLote.filter((f) => !aplicadas.includes(version(f)))
  if (pendientes.length) {
    console.log(`\n== Lote ${lote}: ${pendientes.length} migración(es)`)
    const d = mkdtempSync(join(tmpdir(), 'deejota-lote-'))
    try {
      mkdirSync(join(d, 'supabase', 'migrations'), { recursive: true })
      copyFileSync('supabase/config.toml', join(d, 'supabase', 'config.toml'))
      for (const f of archivos.filter((x) => version(x) <= tope)) copyFileSync(join('supabase/migrations', f), join(d, 'supabase', 'migrations', f))
      const base = ['db', 'push', '--db-url', O.urlCli, '--workdir', d, '--skip-vault', '--output-format', 'json']
      const seco = cli([...base, '--dry-run'])
      const vistas = migracionesDelDryRun(seco.stdout)
      if (seco.status !== 0 || vistas === null || JSON.stringify(vistas) !== JSON.stringify(pendientes)) {
        parar(`el dry-run del lote ${lote} no coincide (código ${seco.status}; listadas: ${vistas?.join(', ') ?? 'no interpretable'}) ${O.sanear(String(seco.stderr).split('\n').find((l) => /error/i.test(l)) ?? '')}`)
      }
      console.log(pendientes.map((f) => `   · ${f}`).join('\n'))
      const push = cli([...base, '--yes'])
      aplicadas = historial()
      const esperadas = archivos.map(version).filter((v) => v <= tope)
      informe.lotes.push({ lote, previstas: pendientes, codigo: push.status, aplicadasTotal: aplicadas.length })
      if (push.status !== 0 || JSON.stringify(aplicadas) !== JSON.stringify(esperadas)) {
        const detalle = O.sanear(`${push.stdout}\n${push.stderr}`).split('\n').filter((l) => /error|ERROR|failed/.test(l)).slice(0, 4).join(' | ').slice(0, 600)
        informe.fallo = { lote, noAplicada: pendientes.find((f) => !aplicadas.includes(version(f))) ?? null, detalle }
        parar(`falló el lote ${lote} en ${informe.fallo.noAplicada}: ${detalle}`)
      }
      console.log(`✔ aplicado (historial: ${aplicadas.length})`)
    } finally { rmSync(d, { recursive: true, force: true }) }
  }
  if (delLote.length && delLote.every((f) => aplicadas.includes(version(f)))) {
    // Los postchecks de un lote se comprueban cuando todo él está aplicado (también al reanudar).
    for (const [nombre, consulta, prueba] of [...SEGURIDAD, ...POSTCHECKS[lote]]) {
      if (!prueba(consulta)) parar(`postcheck del lote ${lote}: ${nombre}`)
    }
    console.log(`✔ postchecks del lote ${lote} (${SEGURIDAD.length + POSTCHECKS[lote].length})`)
  }
  if (lote === hasta) break
}

if (aplicadas.length === archivos.length) {
  const referencia = JSON.parse(readFileSync('supabase/staging/referencia_esquema.json', 'utf8'))
  const filas = O.leer(readFileSync('supabase/staging/02_huella_esquema.sql', 'utf8')).split('\n').map((l) => l.split('|')).map(([, nombre, cuantos, md5]) => ({ nombre, cuantos: Number(cuantos), md5: md5 ?? '' }))
  const distintas = referencia.huella.filter((r) => { const f = filas.find((x) => x.nombre === r.nombre); return !f || f.cuantos !== r.cuantos || f.md5 !== r.md5 })
  informe.huella = { filas, distintas: distintas.map((d) => d.nombre) }
  if (distintas.length) parar(`la huella del esquema difiere de la referencia en: ${distintas.map((d) => `${d.nombre} (esperado ${d.cuantos}, hay ${filas.find((x) => x.nombre === d.nombre)?.cuantos})`).join('; ')}`)
  console.log('✔ huella del esquema idéntica a la referencia')
}
informe.estado = 'correcto'; informe.aplicadas = aplicadas; guardar()
console.log(`\n✔ Correcto: ${aplicadas.length} de ${archivos.length} migraciones aplicadas.`)

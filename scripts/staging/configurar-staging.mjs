// Configura Auth (gancho y ajustes de seguridad) y el mantenimiento programado en deejota-staging, y comprueba que funciona. Idempotente.
// Se ejecuta con con-credenciales.ps1. Opciones: --sin-espera (no espera las ejecuciones del cron).
import { resolverObjetivo, REF_STAGING } from './lib/objetivo.mjs'
import { psqlRemotoPorEntrada } from '../lib/io-destino.mjs'
import { ErrorDeGuardia } from './lib/guardia.mjs'

let O
try { O = resolverObjetivo([]) } catch (e) { if (e instanceof ErrorDeGuardia) { console.error(`✘ DENEGADO: ${e.message}`); process.exit(2) } throw e }
const token = process.env.SUPABASE_ACCESS_TOKEN ?? ''
if (!token.startsWith('sbp_fc')) { console.error('✘ DENEGADO: se exige un token de alcance limitado.'); process.exit(2) }
const manejar = (e) => { console.error(`✘ Error: ${O.sanear(e?.message ?? e).split('\n')[0]}`); process.exit(3) }
process.on('uncaughtException', manejar); process.on('unhandledRejection', manejar)
let fallos = 0
const marca = (ok, texto) => { if (!ok) fallos++; console.log(`${ok ? '✔' : '✘'} ${texto}`) }
const espera = (ms) => new Promise((r) => setTimeout(r, ms))

// ── Auth
const URL_AUTH = `https://api.supabase.com/v1/projects/${REF_STAGING}/config/auth`
const api = async (metodo, cuerpo) => { const r = await fetch(URL_AUTH, { method: metodo, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: cuerpo && JSON.stringify(cuerpo), signal: AbortSignal.timeout(30000) }); return { estado: r.status, json: await r.json().catch(() => null) } }
const DESEADO = {
  disable_signup: true, mailer_autoconfirm: false, external_email_enabled: true, external_anonymous_users_enabled: false, external_phone_enabled: false,
  external_google_enabled: false, external_facebook_enabled: false, security_manual_linking_enabled: true, password_min_length: 10,
  password_required_characters: 'abcdefghijklmnopqrstuvwxyz:ABCDEFGHIJKLMNOPQRSTUVWXYZ:0123456789',
  hook_before_user_created_enabled: true, hook_before_user_created_uri: 'pg-functions://postgres/public/hook_before_user_created',
  // Solo para probar la aplicación en este equipo contra staging; no hay ningún sitio publicado.
  site_url: 'http://127.0.0.1:4173', uri_allow_list: 'http://127.0.0.1:4173/**',
}
const antes = await api('GET')
marca(antes.estado === 200, `lectura de la configuración de Auth (${antes.estado})`)
const cambios = Object.fromEntries(Object.entries(DESEADO).filter(([k, v]) => antes.json?.[k] !== v))
console.log(`ℹ ajustes que se cambian: ${Object.keys(cambios).join(', ') || 'ninguno'}`)
if (Object.keys(cambios).length) { const p = await api('PATCH', cambios); marca(p.estado === 200, `actualización de Auth (${p.estado})${p.estado === 200 ? '' : ` ${O.sanear(JSON.stringify(p.json)).slice(0, 300)}`}`) }
const despues = await api('GET')
const distintos = Object.entries(DESEADO).filter(([k, v]) => despues.json?.[k] !== v).map(([k]) => `${k}=${JSON.stringify(despues.json?.[k])}`)
marca(distintos.length === 0, distintos.length ? `ajustes que no quedaron como se pidió: ${distintos.join(', ')}` : 'Auth: registro cerrado, solo correo con confirmación, contraseña robusta, proveedores apagados y gancho activo')

// ── Salvaguarda de identidades sociales (sin habilitar proveedores): el disparador y la función del gancho, en transacciones que se deshacen
const intento = (proveedor, datos) => psqlRemotoPorEntrada(O.urlSql, `
begin;
do $do$
declare uid uuid := gen_random_uuid(); r text := 'ACEPTADA';
begin
  insert into auth.users (instance_id, id, aud, role, email) values ('00000000-0000-0000-0000-000000000000', uid, 'authenticated', 'authenticated', 'prueba-identidad@example.test');
  begin
    insert into auth.identities (id, user_id, provider_id, identity_data, provider, created_at, updated_at) values (gen_random_uuid(), uid, uid::text, '${datos}'::jsonb, '${proveedor}', now(), now());
  exception when others then r := 'RECHAZADA ' || sqlstate; end;
  create temp table __r on commit drop as select r as r;
end $do$;
select r from __r;
rollback;`)
marca(intento('google', '{"sub":"x","email":"prueba-identidad@example.test","email_verified":false}') === 'RECHAZADA 22023', 'una identidad social con correo SIN verificar se rechaza en auth.identities')
marca(intento('facebook', '{"sub":"x"}') === 'RECHAZADA 22023', 'una identidad social sin correo se rechaza')
marca(intento('email', '{"sub":"x","email":"prueba-identidad@example.test"}') === 'ACEPTADA', 'una identidad de correo y contraseña se acepta')
marca(O.leer(`select (public.hook_before_user_created('{"user":{"email":"a@example.test","app_metadata":{"provider":"google"},"user_metadata":{}}}'::jsonb) ? 'error') and public.hook_before_user_created('{"user":{"email":"a@example.test","app_metadata":{"provider":"email"}}}'::jsonb) = '{}'::jsonb`) === 't', 'la función del gancho rechaza al proveedor sin correo verificado y permite el correo')
marca(O.leer("select count(*) from auth.users where email = 'prueba-identidad@example.test'") === '0', 'las pruebas de identidad no dejaron nada')

// ── Mantenimiento programado
const clave = O.servicio.replace(/'/g, "''")
psqlRemotoPorEntrada(O.urlSql, `
create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;
select vault.update_secret(id, '${clave}') from vault.secrets where name = 'purge_service_key';
select vault.create_secret('${clave}', 'purge_service_key') where not exists (select 1 from vault.secrets where name = 'purge_service_key');
`)
marca(true, 'extensiones pg_cron y pg_net habilitadas; clave guardada cifrada en Vault')
const programar = (cuando) => O.escribir(`select cron.schedule('purge-uploads-horario', '${cuando}', $cmd$
  select net.http_post(url := '${O.base}/functions/v1/purge-uploads',
    headers := (select jsonb_build_object('Content-Type', 'application/json', 'apikey', decrypted_secret, 'Authorization', 'Bearer ' || decrypted_secret) from vault.decrypted_secrets where name = 'purge_service_key'),
    body := '{"horas":24,"dias":7}'::jsonb, timeout_milliseconds := 30000)
$cmd$)`)
marca(O.leer("select not has_schema_privilege('authenticated', 'vault', 'usage') and not has_schema_privilege('anon', 'vault', 'usage')") === 't', 'las sesiones de usuario y anon no pueden leer Vault')

if (!process.argv.includes('--sin-espera')) {
  const inicio = O.leer('select now()::text')
  programar('* * * * *')
  console.log('… esperando dos ejecuciones reales del cron (hasta 4 minutos)')
  let ok = 0, estados = ''
  try {
    for (let i = 0; i < 24 && ok < 2; i++) {
      await espera(10000)
      estados = O.leer(`select coalesce(string_agg(status_code::text, ',' order by created), '') from net._http_response where created >= '${inicio}'::timestamptz`)
      ok = estados.split(',').filter((s) => s === '200').length
    }
  } finally { programar('17 * * * *') }
  marca(ok >= 2, `respuestas de purge-uploads lanzadas por el cron: [${estados}]`)
  const corridas = O.leer(`select count(*) from cron.job_run_details d join cron.job j using (jobid) where j.jobname = 'purge-uploads-horario' and d.status = 'succeeded' and d.start_time >= '${inicio}'::timestamptz`)
  marca(Number(corridas) >= 2, `ejecuciones del cron correctas: ${corridas}`)
} else programar('17 * * * *')
marca(O.leer("select schedule || '|' || active::text from cron.job where jobname = 'purge-uploads-horario'") === '17 * * * *|true', 'tarea programada cada hora (minuto 17) y activa')
console.log(fallos ? `\n✘ ${fallos} fallo(s).` : '\n✔ Staging configurado.')
process.exit(fallos ? 1 : 0)

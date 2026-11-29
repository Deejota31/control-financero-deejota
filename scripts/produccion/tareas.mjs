// Tarea programada de limpieza (cada hora) y comprobación de los disparadores. Se ejecuta DESPUÉS de migraciones y funciones. Idempotente.
// La limpieza solo elimina subidas nunca validadas con más de 24 h y mueve comprobantes en cuarentena: no toca datos financieros.
// La clave de servicio se guarda cifrada en Vault y viaja por la entrada estándar (nunca como argumento).
import { psqlRemotoPorEntrada } from '../lib/io-destino.mjs'
import { destino, historial, manejarErrores, migraciones, version } from './lib.mjs'

const D = destino(); manejarErrores(D)
if (!D.ref) { console.error('✘ DENEGADO: falta el destino.'); process.exit(2) }
if (historial(D).at(-1) !== version(migraciones().at(-1))) { console.error('✘ DENEGADO: primero deben estar aplicadas todas las migraciones.'); process.exit(2) }
let fallos = 0
const marca = (ok, texto) => { if (!ok) fallos++; console.log(`${ok ? '✔' : '✘'} ${texto}`) }
const espera = (ms) => new Promise((r) => setTimeout(r, ms))

for (const [tabla, nombre] of [['auth.users', 'on_auth_user_created'], ['auth.identities', 'identities_correo_verificado'], ['storage.objects', 'storage_objects_reserva_ruta'], ['public.expenses', 'expenses_comprobante_validado'], ['public.profiles', 'profiles_avatar_validado']]) {
  marca(D.leer(`select exists (select 1 from pg_trigger where tgrelid = '${tabla}'::regclass and tgname = '${nombre}' and tgenabled = 'O')`) === 't', `disparador ${nombre} activo en ${tabla}`)
}

const clave = D.secreta.replace(/'/g, "''")
psqlRemotoPorEntrada(D.urlSql, `
create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;
select vault.update_secret(id, '${clave}') from vault.secrets where name = 'purge_service_key';
select vault.create_secret('${clave}', 'purge_service_key') where not exists (select 1 from vault.secrets where name = 'purge_service_key');
`)
const inicio = D.leer('select now()::text')
const programar = (cuando) => D.escribir(`select cron.schedule('purge-uploads-horario', '${cuando}', $cmd$
  select net.http_post(url := '${D.base}/functions/v1/purge-uploads',
    headers := (select jsonb_build_object('Content-Type', 'application/json', 'apikey', decrypted_secret, 'Authorization', 'Bearer ' || decrypted_secret) from vault.decrypted_secrets where name = 'purge_service_key'),
    body := '{"horas":24,"dias":7}'::jsonb, timeout_milliseconds := 30000)
$cmd$)`)
programar('* * * * *')
console.log('… esperando una ejecución real de la tarea (hasta 3 minutos)')
let estados = ''
try {
  for (let i = 0; i < 18 && !estados.split(',').includes('200'); i++) {
    await espera(10000)
    estados = D.leer(`select coalesce(string_agg(status_code::text, ',' order by created), '') from net._http_response where created >= '${inicio}'::timestamptz`)
  }
} finally { programar('17 * * * *') }
marca(estados.split(',').includes('200'), `respuesta de purge-uploads lanzada por la tarea: [${estados}]`)
marca(D.leer("select schedule || '|' || active::text from cron.job where jobname = 'purge-uploads-horario'") === '17 * * * *|true', 'tarea programada cada hora (minuto 17) y activa')
marca(D.leer("select not has_schema_privilege('authenticated', 'vault', 'usage') and not has_schema_privilege('anon', 'vault', 'usage')") === 't', 'las sesiones de usuario y anon no pueden leer Vault')
console.log(fallos ? `\n✘ ${fallos} fallo(s).` : '\n✔ Disparadores y tarea programada comprobados.')
process.exit(fallos ? 1 : 0)

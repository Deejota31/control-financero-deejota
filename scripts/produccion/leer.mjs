// SOLO LECTURA (impuesta por el servidor): qué migraciones tiene el destino, cuáles faltan, estado de las de fondos y volumen de datos.
import { readFileSync } from 'node:fs'
import { PRIVILEGIOS, destino, historial, manejarErrores, migraciones, propietarios, version } from './lib.mjs'

const D = destino(); manejarErrores(D)
console.log(`Destino: ${D.nombre}${D.ref ? ` (${D.ref})` : ''} · SOLO LECTURA`)
console.log(`PostgreSQL ${D.leer('show server_version')}`)
const repo = migraciones(), h = historial(D)
const prefijo = h.every((v, i) => v === version(repo[i] ?? ''))
console.log(`\nHistorial: ${h.length} migraciones registradas${h.length ? ` (última ${h.at(-1)})` : ''} · en el repositorio: ${repo.length}`)
console.log(prefijo ? '✔ el historial es un prefijo exacto del repositorio' : '✘ el historial NO es un prefijo exacto del repositorio')
const faltan = repo.filter((f) => !h.includes(version(f)))
const ajenas = h.filter((v) => !repo.some((f) => version(f) === v))
if (ajenas.length) console.log(`✘ registradas que no están en el repositorio: ${ajenas.join(', ')}`)
console.log(`Faltan según el historial (${faltan.length}):\n${faltan.map((f) => `  · ${f}`).join('\n') || '  ninguna'}`)

console.log('\nFondos multimoneda (comprobado por la estructura, no por el historial):')
const consulta = readFileSync('docs/lanzamiento/comprobar_produccion_fondos.sql', 'utf8').replace(/--[^\n]*/g, '').trim().replace(/;$/, '')
for (const l of D.leer(consulta).split('\n')) { const [m, ok] = l.split('|'); console.log(`  ${ok === 't' ? '✔' : '✘'} ${m}`) }

console.log('\nEstructura:')
const objetos = D.leer(`select string_agg(n || '=' || coalesce(to_regclass(n)::text is not null, false)::text, ' ' order by n) from unnest(array['public.exchange_rate_quotes','public.expense_uncovered','public.validated_uploads','public.user_consents','public.validation_attempts','public.data_requests']) n`)
console.log(`  ${objetos}`)
console.log('\nVolumen de datos (solo recuentos):')
for (const t of ['auth.users', 'public.households', 'public.expenses', 'public.funds', 'public.expense_fund_allocations', 'public.budget_periods', 'public.events', 'storage.objects']) {
  const existe = D.leer(`select to_regclass('${t}') is not null`) === 't'
  console.log(`  ${t}: ${existe ? D.leer(`select count(*) from ${t}`) : 'no existe'}`)
}
console.log(`  buckets: ${D.leer("select coalesce(string_agg(id || (case when public then ' (PÚBLICO)' else ' (privado)' end), ', '), 'ninguno') from storage.buckets")}`)
console.log(`  hogares con más de un miembro: ${D.leer('select count(*) from (select household_id from public.household_members group by 1 having count(*) > 1) x')}`)
console.log('Permisos necesarios (propietario de la base / de public: ' + propietarios(D) + '):')
for (const [nombre, q] of PRIVILEGIOS) console.log('  ' + (D.leer(q) === 't' ? '✔' : '✘') + ' ' + nombre)
process.exit(prefijo && !ajenas.length ? 0 : 1)

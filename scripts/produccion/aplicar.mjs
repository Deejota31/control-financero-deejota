// Aplica las migraciones pendientes DE UNA EN UNA, comprobando tras cada una que no se pierde ni altera ningún dato previo. No reintenta, no
// revierte, no repara el historial. Primero se ensaya sobre la copia restaurada (--ensayo=gd_restauracion --respaldo-de=produccion); en el destino
// real exige un respaldo verificado y reciente, sin cambios desde entonces, y que el ensayo haya terminado bien. Un cambio no visto en el ensayo detiene.
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { cli } from '../staging/lib/objetivo.mjs'
import { migracionesDelDryRun } from '../staging/lib/solo-lectura.mjs'
import { PRIVILEGIOS, columnasActuales, destino, diferencias, historial, huella, manejarErrores, migraciones, ultimoRespaldo, version } from './lib.mjs'

const D = destino(); manejarErrores(D)
const origen = D.nombre === 'ensayo' ? process.argv.find((a) => a.startsWith('--respaldo-de='))?.slice(14) : D.nombre
const dir = origen && ultimoRespaldo(origen)
const parar = (m) => { console.error(`\n✘ DETENIDO: ${m}`); process.exit(1) }
if (!dir) parar('no hay ningún respaldo.')
const manifiesto = JSON.parse(readFileSync(join(dir, 'manifiesto.json'), 'utf8'))
if (!manifiesto.verificado) parar('el último respaldo no está verificado.')
const archivos = migraciones()
let aplicadas = historial(D)
if (!aplicadas.every((v, i) => v === version(archivos[i] ?? ''))) parar('el historial no es un prefijo exacto de las migraciones del repositorio.')
if (D.nombre !== 'ensayo') {
  if (manifiesto.proyecto !== D.ref) parar('el respaldo es de otro proyecto.')
  if (Date.now() - Date.parse(manifiesto.fecha) > 6 * 3600e3) parar('el respaldo tiene más de 6 horas: toma otro.')
  if (!manifiesto.ensayo?.correcto) parar('falta el ensayo correcto sobre la copia restaurada.')
  const cambios = diferencias(manifiesto.huella, huella(D, manifiesto.columnas))
  if (cambios.length && JSON.stringify(aplicadas) === JSON.stringify(manifiesto.historial)) parar(`los datos cambiaron desde el respaldo (${cambios.map((c) => c.tabla).join(', ')}): toma otro respaldo.`)
}
const pendientes = archivos.filter((f) => !aplicadas.includes(version(f)))
console.log(`Destino: ${D.nombre} · aplicadas ${aplicadas.length} · pendientes ${pendientes.length}`)
for (const [nombre, q] of PRIVILEGIOS) if (D.leer(q) !== 't') parar('falta el privilegio: ' + nombre + '.')
const vistos = new Set()
for (const f of pendientes) {
  const columnas = columnasActuales(D)
  const antes = huella(D, columnas)
  const d = mkdtempSync(join(tmpdir(), 'deejota-migracion-'))
  try {
    mkdirSync(join(d, 'supabase', 'migrations'), { recursive: true })
    copyFileSync('supabase/config.toml', join(d, 'supabase', 'config.toml'))
    for (const x of archivos.filter((y) => version(y) <= version(f))) copyFileSync(join('supabase/migrations', x), join(d, 'supabase', 'migrations', x))
    const base = ['db', 'push', '--db-url', D.urlCli, '--workdir', d, '--skip-vault', '--output-format', 'json']
    const seco = cli([...base, '--dry-run'])
    const lista = migracionesDelDryRun(seco.stdout)
    if (seco.status !== 0 || JSON.stringify(lista) !== JSON.stringify([f])) parar(`el dry-run de ${f} no coincide (${lista?.join(', ') ?? 'no interpretable'}).`)
    const push = cli([...base, '--yes'])
    aplicadas = historial(D)
    if (push.status !== 0 || aplicadas.at(-1) !== version(f)) parar(`falló ${f}: ${D.sanear(`${push.stdout}\n${push.stderr}`).split('\n').filter((l) => /error|failed/i.test(l)).slice(0, 3).join(' | ').slice(0, 500)}. Aplicadas: ${aplicadas.length}.`)
  } finally { rmSync(d, { recursive: true, force: true }) }
  const dif = diferencias(antes, huella(D, columnas))
  const perdidas = dif.filter((x) => x.despues < x.antes)
  if (perdidas.length) parar(`${f} redujo filas en ${perdidas.map((p) => `${p.tabla} (${p.antes} → ${p.despues})`).join(', ')}.`)
  for (const x of dif) vistos.add(`${f}:${x.tabla}`)
  if (D.nombre !== 'ensayo') {
    const nuevos = dif.filter((x) => !manifiesto.ensayo.cambios.includes(`${f}:${x.tabla}`))
    if (nuevos.length) parar(`${f} cambió datos que el ensayo no cambió: ${nuevos.map((n) => n.tabla).join(', ')}.`)
  }
  console.log(`✔ ${f}${dif.length ? ` · cambió: ${dif.map((x) => `${x.tabla} (${x.antes} → ${x.despues} filas)`).join(', ')}` : ' · datos previos idénticos'}`)
}
// Comprobaciones finales
const cierto = (n, q) => { const ok = D.leer(q) === 't'; console.log(`${ok ? '✔' : '✘'} ${n}`); if (!ok) parar(n) }
cierto('todas las tablas de public tienen RLS', "select count(*) = 0 from pg_tables where schemaname = 'public' and not rowsecurity")
cierto('ningún bucket es público', 'select count(*) = 0 from storage.buckets where public')
cierto('anon sin privilegios sobre tablas de public', "select count(*) = 0 from information_schema.role_table_grants where table_schema = 'public' and grantee = 'anon'")
cierto('las cuentas existentes tienen el onboarding completado', "select count(*) = 0 from public.profiles where onboarding_status <> 'completed'")
cierto('eliminación de cuenta deshabilitada y sin plazos de retención', 'select not (select eliminacion_habilitada from public.ajustes_privacidad) and not exists (select 1 from public.politica_retencion where dias is not null)')
cierto('conciliación: cubierto + no cubierto = importe en todo gasto activo con fondos', "select count(*) = 0 from public.expenses e where e.status = 'active' and exists (select 1 from public.expense_fund_allocations a where a.expense_id = e.id) and (select coalesce(sum(a.amount), 0) from public.expense_fund_allocations a where a.expense_id = e.id) + (select coalesce(sum(u.uncovered_amount), 0) from public.expense_uncovered u where u.expense_id = e.id) <> e.amount")
const referencia = JSON.parse(readFileSync('supabase/staging/referencia_esquema.json', 'utf8'))
const filas = D.leer(readFileSync('supabase/staging/02_huella_esquema.sql', 'utf8')).split('\n').map((l) => l.split('|'))
const distintas = referencia.huella.filter((r) => { const x = filas.find((y) => y[1] === r.nombre); return !x || Number(x[2]) !== r.cuantos || (x[3] ?? '') !== r.md5 })
console.log(distintas.length ? `ℹ el esquema difiere de la referencia en: ${distintas.map((d) => `${d.nombre} (esperado ${d.cuantos}, hay ${filas.find((y) => y[1] === d.nombre)?.[2]})`).join('; ')}` : '✔ esquema idéntico al requerido por la nueva versión')
if (D.nombre === 'ensayo') {
  manifiesto.ensayo = { correcto: true, fecha: new Date().toISOString(), cambios: [...vistos], esquemaDistinto: distintas.map((d) => d.nombre) }
  writeFileSync(join(dir, 'manifiesto.json'), JSON.stringify(manifiesto, null, 2))
} else if (distintas.some((d) => !manifiesto.ensayo.esquemaDistinto.includes(d.nombre))) parar('el esquema final difiere de lo visto en el ensayo.')
console.log(`\n✔ Correcto: ${historial(D).length} de ${archivos.length} migraciones.`)

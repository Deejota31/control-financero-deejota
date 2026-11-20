// Siembra datos financieros SINTÉTICOS con los mismos RPC que usa la aplicación. Uso:
//   node scripts/staging/sembrar-datos-sinteticos.mjs                       → simulacro: muestra el plan, NO se conecta a nada (por defecto)
//   node scripts/staging/sembrar-datos-sinteticos.mjs --ejecutar --destino=staging   → crea los datos (guardia + CONFIRMO_STAGING + variables STAGING_*)
//   node scripts/staging/sembrar-datos-sinteticos.mjs --limpiar --destino=staging    → elimina SOLO los usuarios sint-*@<dominio> (cascada en sus hogares)
// `--destino=local` existe para ensayar el script contra Supabase local; el destino remoto exige la guardia completa y nunca acepta producción.
// Las contraseñas generadas se guardan en qa/staging/ (no versionado) y nunca se imprimen.
import { randomBytes } from 'node:crypto'
import { mkdirSync, writeFileSync } from 'node:fs'
import { elegirDestino, resolverDestino } from '../lib/destino-auditoria.mjs'
import { estadoLocal, psqlLocal, psqlRemoto } from '../lib/io-destino.mjs'
import { DOMINIO_POR_DEFECTO, generarPlan, verificarPlanSintetico } from './lib/plan-sintetico.mjs'

const args = process.argv.slice(2)
const valor = (n, d) => args.find((a) => a.startsWith(`--${n}=`))?.slice(n.length + 3) ?? d
const dominio = valor('dominio', process.env.DOMINIO_PRUEBAS ?? DOMINIO_POR_DEFECTO)
const plan = generarPlan({ dominio, usuarios: Number(valor('usuarios', 2)), gastosPorUsuario: Number(valor('gastos', 12)), semilla: Number(valor('semilla', 20261120)) })
const problemas = verificarPlanSintetico(plan, dominio)
if (problemas.length) { console.error('Plan no sintético:', problemas.join('; ')); process.exit(1) }

const ejecutar = args.includes('--ejecutar'), limpiar = args.includes('--limpiar')
if (!ejecutar && !limpiar) {
  console.log(`SIMULACRO (no se conecta a nada). Dominio de pruebas: ${dominio}`)
  for (const u of plan) console.log(`  ${u.correo}: 2 fondos + ${u.gastos.length} gastos (suma ${u.gastos.reduce((s, g) => s + g.importe, 0).toFixed(2)} PEN), todo con prefijo SINT-`)
  console.log('Para ejecutar: --ejecutar --destino=staging (variables STAGING_* y CONFIRMO_STAGING=si-es-staging).')
  process.exit(0)
}

const destino = elegirDestino(args)
const D = resolverDestino(destino, process.env, { estadoLocal, psqlLocal, psqlRemoto })
const cab = (token) => ({ apikey: D.anon, 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) })
const admin = (ruta, metodo, cuerpo) => fetch(`${D.base}${ruta}`, { method: metodo, headers: { apikey: D.servicio, Authorization: `Bearer ${D.servicio}`, 'Content-Type': 'application/json' }, body: cuerpo ? JSON.stringify(cuerpo) : undefined })
const rpc = async (token, nombre, args) => { const r = await fetch(`${D.base}/rest/v1/rpc/${nombre}`, { method: 'POST', headers: cab(token), body: JSON.stringify(args) }); const t = await r.text(); if (!r.ok) throw new Error(`${nombre}: ${r.status}`); return t ? JSON.parse(t) : null }
const COND = `email like 'sint-%@${dominio.replace(/'/g, "''")}'`

if (limpiar) {
  const ids = D.sql(`select id from auth.users where ${COND}`).split(/\s+/).filter(Boolean)
  for (const id of ids) await admin(`/auth/v1/admin/users/${id}`, 'DELETE')
  console.log(`Usuarios sintéticos eliminados: ${ids.length}. Restantes: ${D.sql(`select count(*) from auth.users where ${COND}`)}`)
  process.exit(0)
}

if (D.sql(`select count(*) from auth.users where ${COND}`) !== '0') { console.error('Ya existen usuarios sintéticos; ejecute --limpiar primero (idempotencia explícita).'); process.exit(1) }
const marca = new Date().toISOString().replace(/[:.]/g, '-'), salida = { fecha: new Date().toISOString(), destino: D.destino, ...(D.ref ? { proyecto: D.ref } : {}), usuarios: [] }
for (const u of plan) {
  const clave = `Sint-${randomBytes(9).toString('base64url')}-1aA`
  const c = await admin('/auth/v1/admin/users', 'POST', { email: u.correo, password: clave, email_confirm: true, user_metadata: { full_name: u.nombre } })
  if (!c.ok) throw new Error(`No se pudo crear ${u.alias}: ${c.status}`)
  const id = (await c.json()).id
  const t = await (await fetch(`${D.base}/auth/v1/token?grant_type=password`, { method: 'POST', headers: cab(), body: JSON.stringify({ email: u.correo, password: clave }) })).json()
  const token = t.access_token
  const hogar = D.sql(`select household_id from public.profiles where user_id = '${id}'`)
  D.sql(`select public.bootstrap_catalog('${hogar}')`)
  const periodo = await rpc(token, 'ensure_period_rpc', { p_date: u.gastos[0]?.fecha ?? new Date().toISOString().slice(0, 10) })
  const idPeriodo = periodo?.id ?? periodo
  await rpc(token, 'save_fund', { p: { name: u.fondoGeneral.name, is_general: true, default_amount: u.fondoGeneral.importe, period_id: idPeriodo, period_amount: u.fondoGeneral.importe, scope_rules: [], payment_rules: [] } })
  const amb = D.sql(`select id from public.ambitos where household_id='${hogar}' order by name limit 1`)
  const cat = D.sql(`select id from public.categorias where household_id='${hogar}' and ambito_id='${amb}' limit 1`)
  const med = D.sql(`select id from public.medios_pago where household_id='${hogar}' limit 1`)
  for (const g of u.gastos) await rpc(token, 'create_expense', { p: { description: g.descripcion, amount: g.importe, expense_date: g.fecha, ambito_id: amb, categoria_id: cat, payment_method_id: med, expense_type: 'variable', is_recurring: false }, p_key: crypto.randomUUID() })
  salida.usuarios.push({ alias: u.alias, correo: u.correo, id, hogar, clave, gastos: u.gastos.length })
  console.log(`✔ ${u.alias}: hogar creado, 1 fondo, ${u.gastos.length} gastos`)
}
mkdirSync('qa/staging', { recursive: true })
writeFileSync(`qa/staging/sinteticos-${marca}.json`, JSON.stringify(salida, null, 2))
console.log(`Contraseñas guardadas en qa/staging/sinteticos-${marca}.json (no versionado). Para eliminar todo: --limpiar.`)

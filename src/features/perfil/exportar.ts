import { construirCsvGastos, construirRespaldo, type AsignacionFila, type DatosRespaldo, type GastoFila, type NoCubiertoFila } from '@/domain/exportacion'
import { tablasExportables } from '@/domain/inventarioDatos'
import { leerTodo } from '@/lib/leerTodo'
import { MARCA } from '@/lib/marca'
import { supabase } from '@/lib/supabase'
import { crearZip, type EntradaZip } from '@/lib/zip'

/** Tablas de las que se lee con la sesión del navegador (clave pública + RLS): solo se obtienen filas del propio hogar. */
type Tabla =
  | 'events' | 'event_items' | 'event_commitments' | 'expense_uncovered'
  | 'households' | 'ambitos' | 'categorias' | 'subcategorias' | 'medios_pago' | 'funds' | 'fund_scope_rules' | 'fund_payment_rules'
  | 'budget_periods' | 'fund_period_budgets' | 'expense_templates' | 'expenses' | 'expense_fund_allocations'

export type Progreso = (texto: string) => void

export function esCancelacion(e: unknown): boolean {
  const m = e instanceof Error ? `${e.name} ${e.message}` : String(e)
  return /abort/i.test(m)
}

/** Lee una tabla completa, por páginas, con verificación del total y cancelación. */
async function leerTabla<T = Record<string, unknown>>(tabla: Tabla, etiqueta: string, signal: AbortSignal, progreso: Progreso): Promise<T[]> {
  return leerTodo<T>(async (d, h) => {
    signal.throwIfAborted()
    progreso(`Leyendo ${etiqueta}… ${d.toLocaleString('es-PE')} registros`)
    const r = await supabase.from(tabla).select('*', { count: 'exact' }).order(tabla === 'expense_uncovered' ? 'expense_id' : 'id').range(d, h).abortSignal(signal)
    return r as unknown as { data: T[] | null; error: { message: string } | null; count: number | null }
  })
}

export interface OpcionesExportarCsv { incluirAnulados: boolean; desde?: string; hasta?: string }

export async function generarCsvGastos(o: OpcionesExportarCsv, signal: AbortSignal, progreso: Progreso): Promise<string> {
  const gastos = await leerTabla<GastoFila>('expenses', 'gastos', signal, progreso)
  const ambitos = await leerTabla<{ id: string; name: string }>('ambitos', 'ámbitos', signal, progreso)
  const categorias = await leerTabla<{ id: string; name: string }>('categorias', 'categorías', signal, progreso)
  const subcategorias = await leerTabla<{ id: string; name: string }>('subcategorias', 'subcategorías', signal, progreso)
  const medios = await leerTabla<{ id: string; name: string }>('medios_pago', 'medios de pago', signal, progreso)
  const fondos = await leerTabla<{ id: string; name: string }>('funds', 'fondos', signal, progreso)
  const asignaciones = await leerTabla<AsignacionFila>('expense_fund_allocations', 'imputaciones a fondos', signal, progreso)
  const noCubierto = await leerTabla<NoCubiertoFila>('expense_uncovered', 'gastos sin cubrir', signal, progreso)
  progreso('Preparando archivo…')
  return construirCsvGastos({ gastos, ambitos, categorias, subcategorias, medios, fondos, asignaciones, noCubierto, ...o })
}

export async function generarRespaldo(
  perfil: DatosRespaldo['perfil'], signal: AbortSignal, progreso: Progreso,
): Promise<ReturnType<typeof construirRespaldo>> {
  const l = (t: Tabla, e: string) => leerTabla(t, e, signal, progreso)
  const hogar = (await l('households', 'hogar'))[0] ?? null
  const datos: DatosRespaldo = {
    perfil, hogar,
    eventos: await l('events', 'eventos'), conceptos_evento: await l('event_items', 'conceptos de eventos'), compromisos_evento: await l('event_commitments', 'compromisos de eventos'),
    ambitos: await l('ambitos', 'ámbitos'), categorias: await l('categorias', 'categorías'), subcategorias: await l('subcategorias', 'subcategorías'), medios_pago: await l('medios_pago', 'medios de pago'),
    fondos: await l('funds', 'fondos'), reglas_ambito: await l('fund_scope_rules', 'reglas de cobertura'), reglas_medio: await l('fund_payment_rules', 'reglas de medios de pago'),
    periodos: await l('budget_periods', 'períodos'), presupuestos_fondo: await l('fund_period_budgets', 'presupuestos por fondo'),
    gastos: await l('expenses', 'gastos'), imputaciones: await l('expense_fund_allocations', 'imputaciones a fondos'), plantillas: await l('expense_templates', 'plantillas'),
    no_cubierto: await l('expense_uncovered', 'gastos sin cubrir'),
  }
  progreso('Preparando archivo…')
  return construirRespaldo(datos, new Date().toISOString())
}

export interface ArchivoNoIncluido { bucket: string; ruta: string; motivo: string }
export interface ExportacionCompleta { zip: Uint8Array<ArrayBuffer>; archivos: number; noIncluidos: ArchivoNoIncluido[] }
type Filas = Record<string, unknown>[]

/** Lee una tabla entera con un orden estable. Si una página falla o falta alguna fila, la exportación completa falla (nunca sale parcial). */
async function leerOrdenada(tabla: string, orden: string[], signal: AbortSignal, progreso: Progreso): Promise<Filas> {
  return leerTodo<Record<string, unknown>>(async (d, h) => {
    signal.throwIfAborted()
    progreso(`Leyendo ${tabla.replaceAll('_', ' ')}…`)
    let q = supabase.from(tabla as Tabla).select('*', { count: 'exact' })
    for (const c of orden) q = q.order(c)
    const r = await q.range(d, h).abortSignal(signal)
    return r as unknown as { data: Filas | null; error: { message: string } | null; count: number | null }
  })
}

/**
 * Todo lo que la persona tiene en la aplicación: su cuenta de acceso, cada tabla legible según `INVENTARIO_DATOS` y sus archivos (comprobantes y
 * foto). Un archivo que el servidor no entrega (pendiente, rechazado o en cuarentena) se anota en el índice; nunca se omite en silencio.
 */
export async function generarExportacionCompleta(signal: AbortSignal, progreso: Progreso): Promise<ExportacionCompleta> {
  const { data: sesion, error: sinCuenta } = await supabase.auth.getUser()
  if (sinCuenta || !sesion.user) throw new Error('No se pudo leer tu cuenta.')
  const u = sesion.user
  const tablas: Record<string, Filas> = {}
  for (const [tabla, orden] of tablasExportables()) tablas[tabla] = await leerOrdenada(tabla, orden, signal, progreso)
  const intentos = await supabase.rpc('mis_intentos_validacion').abortSignal(signal)
  if (intentos.error) throw new Error(intentos.error.message)
  tablas.validation_attempts = intentos.data ?? []

  const rutas = { comprobantes: new Set<string>(), avatares: new Set<string>() }
  const anotar = (bucket: unknown, ruta: unknown) => {
    if ((bucket === 'comprobantes' || bucket === 'avatares') && typeof ruta === 'string' && ruta) rutas[bucket].add(ruta)
  }
  for (const g of tablas.expenses) anotar('comprobantes', g.receipt_path)
  for (const f of [...tablas.validated_uploads, ...tablas.legacy_receipts]) anotar(f.bucket, f.path)
  for (const p of tablas.profiles) anotar('avatares', p.avatar_path)

  const entradas: EntradaZip[] = []
  const noIncluidos: ArchivoNoIncluido[] = []
  const pendientes = Object.entries(rutas).flatMap(([bucket, s]) => [...s].map((ruta) => ({ bucket, ruta })))
  for (const [i, { bucket, ruta }] of pendientes.entries()) {
    signal.throwIfAborted()
    progreso(`Descargando archivos… ${i + 1} de ${pendientes.length}`)
    const { data, error } = await supabase.storage.from(bucket).download(ruta)
    if (error || !data) noIncluidos.push({ bucket, ruta, motivo: 'El archivo ya no existe o no está disponible para descarga (pendiente, rechazado o en cuarentena).' })
    else entradas.push({ nombre: `archivos/${bucket}/${ruta}`, datos: new Uint8Array(await data.arrayBuffer()) })
  }
  signal.throwIfAborted()
  progreso('Preparando archivo…')
  const datos = {
    aplicacion: MARCA.nombre,
    exportado_en: new Date().toISOString(),
    cuenta: {
      id: u.id, correo: u.email ?? null, telefono: u.phone || null, creada_en: u.created_at, ultimo_acceso: u.last_sign_in_at ?? null,
      correo_confirmado_en: u.email_confirmed_at ?? null, metadatos: u.user_metadata,
      metodos_de_acceso: (u.identities ?? []).map((x) => ({ proveedor: x.provider, correo: (x.identity_data as { email?: string } | undefined)?.email ?? null, creado_en: x.created_at ?? null })),
    },
    tablas,
  }
  const indice = {
    nota: 'datos.json contiene tu cuenta y tus registros; la carpeta archivos/ contiene tus comprobantes y tu foto. No incluye contraseñas, tokens ni claves.',
    registros_por_tabla: Object.fromEntries(Object.entries(tablas).map(([t, f]) => [t, f.length])),
    archivos_incluidos: entradas.map((e) => e.nombre),
    archivos_no_incluidos: noIncluidos,
  }
  const texto = (v: unknown) => new TextEncoder().encode(JSON.stringify(v, null, 2))
  return { zip: crearZip([{ nombre: 'indice.json', datos: texto(indice) }, { nombre: 'datos.json', datos: texto(datos) }, ...entradas]), archivos: entradas.length, noIncluidos }
}

/** Constancia de la exportación en la trazabilidad de la cuenta. No bloquea ni deshace la descarga si falla. */
export async function registrarExportacion(tipo: 'csv' | 'respaldo' | 'completa'): Promise<void> {
  try {
    await supabase.rpc('registrar_exportacion', { p_tipo: tipo })
  } catch {
    /* la descarga ya ocurrió */
  }
}

/**
 * Cálculos de las pestañas Histórico y Análisis del Dashboard y de las tablas de detalle. Funciones puras: aplican los mismos filtros cruzados que
 * el panel (ver `dashboard_panel`) y suman en céntimos enteros, así cada gráfico concilia con los indicadores.
 */
import { aCentimos, deCentimos } from './dinero'
import { idsDe } from './idsFiltro'

export interface Movimiento {
  id: string
  expense_date: string
  amount: number | string
  status: string
  expense_type: string
  ambito_id: string
  categoria_id: string
  subcategoria_id: string | null
  payment_method_id: string
}

export interface FiltrosMovimiento {
  ambito: string
  categoria: string
  subcategoria: string
  medio: string
  tipo: string
  dia: string
}

export type ClaveGrupo = 'ambito_id' | 'categoria_id' | 'subcategoria_id' | 'payment_method_id'

export const esActivo = (g: { status: string }) => g.status === 'active'

/** Mismas reglas que el panel: categoría y subcategoría admiten varios ids (clasificaciones con el mismo nombre). `excluir` deja ver alternativas. */
export function filtrarMovimientos<T extends Movimiento>(filas: T[], f: FiltrosMovimiento, excluir: (keyof FiltrosMovimiento)[] = []): T[] {
  const v = (k: keyof FiltrosMovimiento) => (excluir.includes(k) ? '' : f[k])
  const cats = idsDe(v('categoria')), subs = idsDe(v('subcategoria'))
  return filas.filter((g) =>
    (!v('ambito') || g.ambito_id === v('ambito')) && (!cats.length || cats.includes(g.categoria_id)) && (!subs.length || (g.subcategoria_id !== null && subs.includes(g.subcategoria_id))) &&
    (!v('medio') || g.payment_method_id === v('medio')) && (!v('tipo') || g.expense_type === v('tipo')) && (!v('dia') || g.expense_date === v('dia')))
}

/** Total de los movimientos activos, en soles. */
export const totalActivo = (filas: Movimiento[]): number => deCentimos(filas.reduce((s, g) => (esActivo(g) ? s + aCentimos(g.amount) : s), 0))

export interface Grupo<T> { id: string; total: number; cantidad: number; filas: T[] }

/** Agrupa los activos; cada movimiento cae en un único grupo (los que no tienen la clave van a ''). */
export function agruparMovimientos<T extends Movimiento>(filas: T[], clave: ClaveGrupo): Grupo<T>[] {
  const m = new Map<string, { centimos: number; filas: T[] }>()
  for (const g of filas) {
    if (!esActivo(g)) continue
    const id = g[clave] ?? ''
    const x = m.get(id) ?? { centimos: 0, filas: [] }
    x.centimos += aCentimos(g.amount)
    x.filas.push(g)
    m.set(id, x)
  }
  return [...m].map(([id, x]) => ({ id, total: deCentimos(x.centimos), cantidad: x.filas.length, filas: x.filas })).sort((a, b) => b.total - a.total || a.id.localeCompare(b.id))
}

export const porcentaje = (parte: number, todo: number): number | null => (todo > 0 ? (parte / todo) * 100 : null)

const dd = (n: number) => String(n).padStart(2, '0')
/** Último día (yyyy-MM-dd) del mes `yyyy-MM`. */
export function finDeMes(mes: string): string {
  const [y, m] = mes.split('-').map(Number)
  return `${mes}-${dd(new Date(Date.UTC(y, m, 0)).getUTCDate())}`
}
/** `n` meses naturales (yyyy-MM) que terminan en `ultimo`. */
export function ultimosMeses(ultimo: string, n: number): string[] {
  const [y, m] = ultimo.split('-').map(Number)
  return Array.from({ length: n }, (_, i) => new Date(Date.UTC(y, m - 1 - (n - 1 - i), 1)).toISOString().slice(0, 7))
}
export const moverMes = (mes: string, paso: number): string => {
  const [y, m] = mes.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1 + paso, 1)).toISOString().slice(0, 7)
}

/**
 * Recorta la serie de meses: empieza en el primero con registros (de cualquier clasificación). Un mes intermedio sin gasto se conserva en cero.
 */
export function mesesConHistorial(meses: string[], filas: { expense_date: string }[]): string[] {
  const primero = meses.findIndex((mes) => filas.some((g) => g.expense_date.startsWith(mes)))
  return primero < 0 ? [] : meses.slice(primero)
}

/**
 * Intensidad 0–4 de un día del calendario por CUARTILES de los días con gasto: cada nivel agrupa una cuarta parte de esos días, así una compra
 * extraordinaria no deja al resto del mes con apariencia de cero.
 */
export function nivelPorCuartil(valor: number, positivos: number[]): number {
  if (valor <= 0 || !positivos.length) return 0
  return Math.min(4, 1 + Math.floor((positivos.filter((v) => v < valor).length / positivos.length) * 4))
}

/** Indicadores de un conjunto de movimientos (solo activos). Sin movimientos, todo es cero. */
export function resumenMovimientos<T extends { status: string; amount: number | string }>(filas: T[]): { total: number; cantidad: number; promedio: number; mayor: T | null } {
  const activos = filas.filter(esActivo)
  const centimos = activos.reduce((s, g) => s + aCentimos(g.amount), 0)
  const mayor = activos.reduce<T | null>((m, g) => (!m || aCentimos(g.amount) > aCentimos(m.amount) ? g : m), null)
  return { total: deCentimos(centimos), cantidad: activos.length, promedio: activos.length ? deCentimos(Math.round(centimos / activos.length)) : 0, mayor }
}

/** Días de un mes y cuántas celdas vacías van antes (semana que empieza en lunes). */
export function rejillaMes(mes: string): { dias: string[]; huecos: number } {
  const n = Number(finDeMes(mes).slice(8))
  return { dias: Array.from({ length: n }, (_, i) => `${mes}-${dd(i + 1)}`), huecos: (new Date(`${mes}-01T00:00:00Z`).getUTCDay() + 6) % 7 }
}

/** Distribución «squarified»: rectángulos proporcionales al total dentro de un lienzo `ancho × alto`. */
export function treemap<T extends { total: number }>(items: T[], ancho: number, alto: number): (T & { x: number; y: number; w: number; h: number })[] {
  const validos = items.filter((i) => i.total > 0).sort((a, b) => b.total - a.total)
  const suma = validos.reduce((s, i) => s + i.total, 0)
  const areas = validos.map((i) => (i.total / suma) * ancho * alto)
  const salida: (T & { x: number; y: number; w: number; h: number })[] = []
  let x = 0, y = 0, w = ancho, h = alto, i = 0
  const peor = (fila: number[], lado: number) => { const s = fila.reduce((a, b) => a + b, 0); return Math.max((lado * lado * Math.max(...fila)) / (s * s), (s * s) / (lado * lado * Math.min(...fila))) }
  while (i < validos.length) {
    const lado = Math.min(w, h)
    const fila = [areas[i]]
    while (i + fila.length < areas.length && peor([...fila, areas[i + fila.length]], lado) <= peor(fila, lado)) fila.push(areas[i + fila.length])
    const grosor = fila.reduce((a, b) => a + b, 0) / lado
    let avance = 0
    for (const area of fila) {
      const largo = area / grosor
      salida.push({ ...validos[i], ...(w >= h ? { x, y: y + avance, w: grosor, h: largo } : { x: x + avance, y, w: largo, h: grosor }) })
      avance += largo
      i += 1
    }
    if (w >= h) { x += grosor; w -= grosor } else { y += grosor; h -= grosor }
  }
  return salida
}

export interface FondoMes { id: string; name: string; is_general: boolean }
export interface Imputacion { expense_id: string; fund_id: string; amount: number | string; fund_amount?: number | string | null }

/**
 * Movimientos de un fondo del panel. En un rango de varios meses el panel une las instancias con el mismo nombre; aquí se aplica la misma regla.
 * Cada fila lleva solo lo imputado a ese fondo (en su moneda), así un gasto repartido no se cuenta dos veces.
 */
export function movimientosDeFondo<T extends Movimiento>(fondoId: string, fondos: FondoMes[], imputaciones: Imputacion[], gastos: T[]): { gasto: T; imputado: number }[] {
  const base = fondos.find((f) => f.id === fondoId)
  if (!base) return []
  const clave = (f: FondoMes) => `${f.is_general}|${f.name.trim().toLowerCase()}`
  const ids = new Set(fondos.filter((f) => clave(f) === clave(base)).map((f) => f.id))
  const porGasto = new Map<string, number>()
  for (const a of imputaciones) if (ids.has(a.fund_id)) porGasto.set(a.expense_id, (porGasto.get(a.expense_id) ?? 0) + aCentimos(a.fund_amount ?? a.amount))
  return gastos.filter((g) => esActivo(g) && porGasto.has(g.id)).map((g) => ({ gasto: g, imputado: deCentimos(porGasto.get(g.id)!) }))
}

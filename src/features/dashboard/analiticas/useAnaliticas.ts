/** Lecturas de las pestañas Histórico y Análisis. Solo consultan: no crean períodos ni modifican datos. */
import { useQueries, useQuery } from '@tanstack/react-query'
import { finDeMes, type FondoMes, type Imputacion } from '@/domain/analiticas'
import { resumirPresupuesto } from '@/domain/presupuesto'
import { useFondosRango } from '@/features/fondos/useFondos'
import { leerTodo } from '@/lib/leerTodo'
import { supabase } from '@/lib/supabase'
import type { PanelDashboard } from '../useDashboard'

export interface PresupuestoMes {
  /** null si el mes no tiene presupuesto (no equivale a cero). */
  asignado: number | null
  imputado: number
  disponible: number | null
  consumoPct: number | null
  fondos: PanelDashboard['fondos']
}

/**
 * Presupuesto de cada mes con la MISMA función del Dashboard (`dashboard_panel` + `resumirPresupuesto`), para que el histórico y el presupuesto
 * consolidado nunca muestren cifras distintas.
 */
export function usePresupuestosMeses(meses: string[], hoy: string) {
  return useQueries({
    queries: meses.map((mes) => ({
      queryKey: ['dashboard', 'panel-mes', mes],
      queryFn: async ({ signal }: { signal: AbortSignal }) => {
        const desde = `${mes}-01`, hasta = finDeMes(mes)
        const { data, error } = await supabase.rpc('dashboard_panel', { p_desde: desde, p_hasta: hasta, p_prev_desde: desde, p_prev_hasta: hasta }).abortSignal(signal)
        if (error) throw error
        return data as unknown as PanelDashboard
      },
    })),
    combine: (resultados) => ({
      cargando: resultados.some((r) => r.isPending),
      error: resultados.some((r) => r.isError),
      reintentar: () => resultados.forEach((r) => { if (r.isError) void r.refetch() }),
      porMes: new Map<string, PresupuestoMes>(resultados.flatMap((r, i) => {
        const p = r.data
        if (!p) return []
        const fondos = (p.fondos ?? []).map((f) => ({ ...f, asignado: Number(f.asignado), consumido: Number(f.consumido), consumido_filtrado: Number(f.consumido_filtrado) }))
        const desde = `${meses[i]}-01`
        const res = resumirPresupuesto({
          presupuesto: p.presupuesto === null || p.presupuesto === undefined ? null : Number(p.presupuesto), usd: p.usd ?? null, gastoRango: Number(p.gasto_rango), imputado: Number(p.imputado_rango), sinFondo: Number(p.sin_fondo), excedente: Number(p.excedente),
          fondos, total: Number(p.total), cantidad: Number(p.cantidad), diasConGasto: Number(p.dias_con_gasto), desde, hasta: finDeMes(meses[i]), hoy, hayFiltros: false,
        })
        // Un período sin fondos no tiene presupuesto: no se compara contra cero.
        const sin = fondos.length === 0 && !res.asignado
        return [[meses[i], { asignado: sin ? null : res.asignado, imputado: res.imputado, disponible: sin ? null : res.disponible, consumoPct: sin ? null : res.consumoPct, fondos }] as const]
      })),
    }),
  })
}

/** Fondos de los meses del rango y sus imputaciones, para listar los movimientos de un fondo. */
export function useImputacionesRango(desde: string, hasta: string, habilitado: boolean) {
  const fondos = useFondosRango(desde, hasta)
  const ids = (fondos.data ?? []).map((f) => f.id)
  const imputaciones = useQuery({
    queryKey: ['fondos', 'imputaciones-rango', ids],
    enabled: habilitado && ids.length > 0,
    queryFn: ({ signal }) => leerTodo<Imputacion>((d, h) => supabase.from('expense_fund_allocations').select('expense_id, fund_id, amount, fund_amount', { count: 'exact' }).in('fund_id', ids).order('id').range(d, h).abortSignal(signal)),
  })
  return {
    fondos: (fondos.data ?? []) as (FondoMes & { icon_key: string; color_token: string | null; color_hex?: string | null; currency?: string })[],
    imputaciones: imputaciones.data ?? [],
    cargando: fondos.isPending || (ids.length > 0 && imputaciones.isPending),
    error: fondos.isError || imputaciones.isError,
    reintentar: () => { void fondos.refetch(); void imputaciones.refetch() },
  }
}

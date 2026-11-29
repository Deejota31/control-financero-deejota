import { useQuery } from '@tanstack/react-query'
import { Calculator, ChevronDown, Coins, Receipt, Search, Trophy } from 'lucide-react'
import { useState } from 'react'
import { Combobox } from '@/components/ui/Combobox'
import { ItemIcon } from '@/components/ui/ItemIcon'
import { Paginacion } from '@/components/ui/Paginacion'
import { Cargando, SkTexto } from '@/components/ui/Skeletons'
import { EmptyState, Pill } from '@/components/ui/States'
import { resumenMovimientos } from '@/domain/analiticas'
import { formatOriginal, formatTasa } from '@/domain/moneda'
import type { Catalogo } from '@/features/catalogo/useCatalogo'
import { cn } from '@/lib/cn'
import { formatFecha, formatFechaLarga, formatSoles } from '@/lib/format'
import { supabase } from '@/lib/supabase'
import type { Gasto } from '@/lib/tipos'
import { IconoColor, Indicadores } from './piezas'

const TAMANOS = [10, 20, 50, 100] as const
const ORDENES = [
  { value: 'recientes', label: 'Más recientes', icon: 'clock' },
  { value: 'antiguos', label: 'Más antiguos', icon: 'calendar' },
  { value: 'mayor', label: 'Mayor importe', icon: 'trending-up' },
  { value: 'menor', label: 'Menor importe', icon: 'trending-down' },
]

export interface FilaTabla { gasto: Gasto; /** Importe que cuenta en esta vista (p. ej. lo imputado a un fondo). */ imputado?: number }

/** Fondos y evento de un movimiento: se consultan solo al abrir su detalle (lectura). */
function useRelacionados(g: Gasto) {
  return useQuery({
    queryKey: ['gastos', 'relacionados', g.id],
    queryFn: async ({ signal }) => {
      const a = await supabase.from('expense_fund_allocations').select('fund_id, amount').eq('expense_id', g.id).abortSignal(signal)
      if (a.error) throw a.error
      const ids = a.data.map((x) => x.fund_id)
      const f = ids.length ? await supabase.from('funds').select('id, name').in('id', ids).abortSignal(signal) : { data: [], error: null }
      if (f.error) throw f.error
      const e = g.event_id ? await supabase.from('events').select('name').eq('id', g.event_id).abortSignal(signal).maybeSingle() : { data: null, error: null }
      if (e.error) throw e.error
      return {
        fondos: a.data.map((x) => `${f.data?.find((y) => y.id === x.fund_id)?.name ?? 'Fondo'} (${formatSoles(Number(x.amount))})`),
        evento: e.data?.name ?? null,
      }
    },
  })
}

function Detalle({ g, catalogo, formato }: { g: Gasto; catalogo: Catalogo; formato: string }) {
  const q = useRelacionados(g)
  const nombre = (lista: { id: string; name: string }[], id: string | null) => lista.find((x) => x.id === id)?.name
  const usd = g.original_currency === 'USD'
  const datos: [string, string | undefined | null][] = [
    ['Descripción', g.description], ['Fecha', `${formatFechaLarga(g.expense_date)} (${formatFecha(g.expense_date, formato)})`],
    ['Ámbito', nombre(catalogo.ambitos, g.ambito_id)], ['Categoría', nombre(catalogo.categorias, g.categoria_id)], ['Subcategoría', nombre(catalogo.subcategorias, g.subcategoria_id)],
    ['Medio de pago', nombre(catalogo.medios, g.payment_method_id)], ['Tipo', g.expense_type === 'fixed' ? 'Fijo' : 'Variable'],
    ['Importe original', formatOriginal(usd ? (g.original_amount ?? g.amount) : g.amount, usd ? 'USD' : 'PEN')], ['Moneda', usd ? 'USD' : 'PEN'],
    ['Conversión', usd ? `${formatSoles(Number(g.amount))} · 1 USD = S/ ${formatTasa(g.exchange_rate)}` : null],
    ['Estado', g.status === 'active' ? 'Activo' : 'Anulado (no suma)'], ['Notas', g.notes], ['Recurrente', g.is_recurring ? 'Sí' : null],
    ['Fondo asociado', q.data ? q.data.fondos.join(' · ') || 'Sin fondo' : null], ['Evento', q.data?.evento],
  ]
  return (
    <div className="border-t border-line/70 bg-surface-2/50 px-3 py-3 sm:pl-16">
      <dl className="grid grid-cols-[repeat(auto-fit,minmax(min(12rem,100%),1fr))] gap-x-4 gap-y-2 text-sm">
        {datos.filter(([, v]) => v).map(([k, v]) => <div key={k} className="min-w-0"><dt className="text-xs text-muted">{k}</dt><dd className="break-words font-medium">{v}</dd></div>)}
      </dl>
      {q.isPending && <Cargando etiqueta="Cargando fondo asociado" className="mt-2"><SkTexto lineas={1} className="w-48" /></Cargando>}
      {q.isError && <p role="alert" className="mt-2 text-xs text-bad">No se pudo consultar el fondo asociado. <button type="button" className="font-semibold underline" onClick={() => void q.refetch()}>Reintentar</button></p>}
    </div>
  )
}

/**
 * Lista de movimientos de cualquier detalle del Dashboard: indicadores, búsqueda, orden, filas expandibles y paginación. Los totales suman solo
 * los movimientos activos mostrados.
 */
export function TablaMovimientos({ filas, catalogo, formato, etiqueta, moneda = 'PEN', vacio = 'No hay movimientos para esta selección' }: { filas: FilaTabla[]; catalogo: Catalogo; formato: string; etiqueta: string; moneda?: 'PEN' | 'USD'; vacio?: string }) {
  const [texto, setTexto] = useState('')
  const [orden, setOrden] = useState('recientes')
  const [pagina, setPagina] = useState(1)
  const [tamano, setTamano] = useState<number>(10)
  const [abierta, setAbierta] = useState('')

  const busqueda = texto.trim().toLowerCase()
  const monto = (f: FilaTabla) => f.imputado ?? Number(f.gasto.amount)
  const halladas = filas.filter((f) => !busqueda || f.gasto.description.toLowerCase().includes(busqueda))
  const clave = (f: FilaTabla) => `${f.gasto.expense_date}${f.gasto.created_at}${f.gasto.id}`
  const ordenadas = [...halladas].sort((a, b) => (orden === 'mayor' ? monto(b) - monto(a) : orden === 'menor' ? monto(a) - monto(b) : orden === 'antiguos' ? clave(a).localeCompare(clave(b)) : clave(b).localeCompare(clave(a))))
  const actual = Math.min(pagina, Math.max(1, Math.ceil(ordenadas.length / tamano)))
  const r = resumenMovimientos(halladas.map((f) => ({ status: f.gasto.status, amount: monto(f), description: f.gasto.description })))
  const anuladas = halladas.length - r.cantidad
  const dinero = (v: number) => (moneda === 'PEN' ? formatSoles(v) : formatOriginal(v, moneda))

  return (
    <div className="flex min-w-0 flex-col gap-3" data-tabla={etiqueta}>
      <Indicadores etiqueta={`Resumen de ${etiqueta.toLowerCase()}`} datos={[
        { etiqueta: busqueda ? 'Total hallado' : 'Total gastado', valor: <span data-total>{dinero(r.total)}</span>, icono: Coins },
        { etiqueta: 'Movimientos', valor: <span data-cantidad>{r.cantidad}</span>, icono: Receipt, acento: 'sky', nota: anuladas ? `${anuladas} ${anuladas === 1 ? 'anulado' : 'anulados'} (no suma)` : undefined },
        { etiqueta: 'Promedio por movimiento', valor: dinero(r.promedio), icono: Calculator, acento: 'teal' },
        { etiqueta: 'Mayor gasto', valor: dinero(r.mayor?.amount ?? 0), icono: Trophy, acento: 'amber', nota: r.mayor ? <span className="line-clamp-1">{r.mayor.description}</span> : undefined },
      ]} />

      <div className="flex flex-wrap items-center gap-2">
        <label className="relative min-w-0 flex-1 basis-52 sm:max-w-xs">
          <span className="sr-only">Buscar por descripción</span>
          <Search className="pointer-events-none absolute left-2.5 top-3 size-4 text-muted" aria-hidden="true" />
          <input type="search" value={texto} onChange={(e) => { setTexto(e.target.value); setPagina(1) }} placeholder="Buscar descripción" className="h-10 w-full rounded-md border border-line bg-surface pl-8 pr-2 text-sm" />
        </label>
        <div className="min-w-0 basis-44 sm:ml-auto sm:w-48 sm:flex-none">
          <Combobox aria-label="Ordenar movimientos" searchable={false} value={orden} options={ORDENES} onChange={(v) => { if (v) { setOrden(v); setPagina(1) } }} className="[&_button]:h-10" />
        </div>
      </div>

      {!ordenadas.length ? <EmptyState title={busqueda ? 'No hay movimientos para esta selección' : vacio} description={busqueda ? 'Ninguna descripción coincide con la búsqueda.' : 'Prueba con otra fecha o ajusta los filtros.'} /> : (
        <ul aria-label={etiqueta} className="flex flex-col divide-y divide-line overflow-hidden rounded-lg border border-line bg-surface">
          {ordenadas.slice((actual - 1) * tamano, actual * tamano).map((f) => {
            const g = f.gasto
            const amb = catalogo.ambitos.find((x) => x.id === g.ambito_id), cat = catalogo.categorias.find((x) => x.id === g.categoria_id), sub = catalogo.subcategorias.find((x) => x.id === g.subcategoria_id)
            const medio = catalogo.medios.find((x) => x.id === g.payment_method_id)
            const anulado = g.status !== 'active', ver = abierta === g.id, usd = g.original_currency === 'USD'
            const ruta = [cat?.name, sub?.name].filter(Boolean).join(' › ')
            return (
              <li key={g.id} data-fila={g.id}>
                <button type="button" aria-expanded={ver} onClick={() => setAbierta(ver ? '' : g.id)}
                  className={cn('grid w-full grid-cols-[2.25rem_minmax(0,1fr)_auto_1rem] items-center gap-x-3 px-3 py-2 text-left transition-colors hover:bg-surface-2/70 lg:grid-cols-[2.25rem_minmax(0,1.1fr)_minmax(0,1.4fr)_9rem_9rem_1rem]', ver && 'bg-surface-2/70')}>
                  <IconoColor icono={sub?.icon_key ?? cat?.icon_key} color={sub?.color_css ?? cat?.color_css} />
                  <span className="min-w-0">
                    <span className="block break-words text-sm font-semibold leading-snug">{g.description}</span>
                    <span className="num block text-xs text-muted">{formatFecha(g.expense_date, formato)}</span>
                  </span>
                  <span className="hidden min-w-0 lg:block">
                    <span className="flex items-center gap-1.5 text-sm"><ItemIcon name={amb?.icon_key} color={amb?.color_css} className="size-3.5 shrink-0" /><span className="truncate">{amb?.name}</span></span>
                    <span className="block truncate text-xs text-muted">{ruta}</span>
                  </span>
                  <span className="hidden min-w-0 items-center gap-1.5 text-sm text-muted lg:flex"><ItemIcon name={medio?.icon_key} color={medio?.color_css} className="size-4 shrink-0" /><span className="truncate">{medio?.name}</span></span>
                  <span className="min-w-0 text-right">
                    <span className={cn('num block text-sm font-semibold', anulado && 'text-muted line-through')}>{dinero(monto(f))}</span>
                    <span className="num flex flex-wrap items-center justify-end gap-1 text-xs text-muted">
                      {f.imputado !== undefined && moneda === 'PEN' && f.imputado !== Number(g.amount) ? `de ${formatSoles(Number(g.amount))}` : usd ? formatOriginal(g.original_amount ?? g.amount, 'USD') : moneda}
                      {anulado && <Pill tone="bad">Anulado</Pill>}
                    </span>
                  </span>
                  <ChevronDown className={cn('size-4 text-muted transition-transform motion-reduce:transition-none', ver && 'rotate-180')} aria-hidden="true" />
                  <span className="col-span-3 col-start-2 block min-w-0 break-words text-xs text-muted lg:hidden">{[amb?.name, ruta].filter(Boolean).join(' › ')} · {medio?.name}</span>
                </button>
                {ver && <Detalle g={g} catalogo={catalogo} formato={formato} />}
              </li>
            )
          })}
        </ul>
      )}
      {ordenadas.length > TAMANOS[0] && <Paginacion pagina={actual} total={ordenadas.length} tamano={tamano} opcionesTamano={TAMANOS} onPagina={setPagina} onTamano={(t) => { setTamano(t); setPagina(1) }} etiqueta={`Paginación de ${etiqueta.toLowerCase()}`} />}
      <p className="text-xs text-muted">Pulsa un movimiento para ver todos sus datos.</p>
    </div>
  )
}

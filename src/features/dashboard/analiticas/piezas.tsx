/** Piezas compartidas por las analíticas del Dashboard: indicadores, selector de meses, barras comparativas, tendencia e iconos con color. */
import { ArrowDownRight, ArrowUpRight, Minus } from 'lucide-react'
import { useState, type ComponentType, type ReactNode } from 'react'
import { IconoAcento, type Acento } from '@/components/ui/Acento'
import { ItemIcon } from '@/components/ui/ItemIcon'
import { cn } from '@/lib/cn'
import { colorVar } from '@/lib/icons'
import { formatSoles } from '@/lib/format'

/** Icono del catálogo sobre un fondo tenue de su propio color. */
export function IconoColor({ icono, color, className }: { icono?: string | null; color?: string | null; className?: string }) {
  const css = colorVar(color || 'pri')
  return (
    <span aria-hidden="true" className={cn('grid size-9 shrink-0 place-items-center rounded-lg', className)} style={{ background: `color-mix(in srgb, ${css} 14%, var(--surface))`, color: css }}>
      <ItemIcon name={icono} className="size-[1.15rem]" />
    </span>
  )
}

export interface Dato { etiqueta: string; valor: ReactNode; icono: ComponentType<{ className?: string }>; acento?: Acento; nota?: ReactNode }

/** Cuadrícula compacta de indicadores con icono (dos columnas en móvil). */
export function Indicadores({ datos, etiqueta }: { datos: Dato[]; etiqueta: string }) {
  return (
    <dl aria-label={etiqueta} className="grid grid-cols-[repeat(auto-fit,minmax(min(8.25rem,100%),1fr))] gap-2">
      {datos.map((d) => (
        <div key={d.etiqueta} className="relative flex min-h-14 min-w-0 flex-col justify-center rounded-lg border border-line bg-surface py-2 pl-2.5 pr-2 sm:pl-[3.25rem] sm:pr-3">
          <dt className="pr-7 text-xs leading-tight text-muted sm:pr-0">
            <span aria-hidden="true" className="absolute right-1 top-1 origin-top-right scale-75 sm:left-2.5 sm:right-auto sm:top-1/2 sm:origin-center sm:-translate-y-1/2 sm:scale-100"><IconoAcento icono={d.icono} acento={d.acento ?? 'indigo'} size="sm" /></span>
            {d.etiqueta}
          </dt>
          <dd className="num break-words text-[0.9375rem] font-semibold leading-snug text-valor">{d.valor}</dd>
          {d.nota && <dd className="break-words text-[0.6875rem] leading-tight text-muted">{d.nota}</dd>}
        </div>
      ))}
    </dl>
  )
}

/** Chips de mes, centrados bajo el gráfico; se reparten en varias filas si no caben. */
export function SelectorMeses({ meses, elegido, onElegir, titulo, texto }: { meses: readonly string[]; elegido: string; onElegir: (m: string) => void; titulo: (m: string) => string; texto: (m: string) => ReactNode }) {
  return (
    <div role="group" aria-label="Elegir mes" className="flex flex-wrap items-stretch justify-center gap-2">
      {meses.map((m) => (
        <button key={m} type="button" data-mes={m} aria-pressed={elegido === m} onClick={() => onElegir(elegido === m ? '' : m)}
          className={cn('flex min-h-14 min-w-40 flex-col items-center justify-center rounded-lg border px-4 py-1.5 text-center transition motion-safe:hover:-translate-y-0.5 hover:border-pri/60 hover:shadow-md', elegido === m ? 'border-pri bg-pri-soft shadow-sm' : 'border-line bg-surface')}>
          <span className="text-xs font-semibold text-muted">{titulo(m)}</span>
          <span className="num text-sm font-semibold text-valor">{texto(m)}</span>
        </button>
      ))}
    </div>
  )
}

export interface Barra { id: string; nombre: string; valor: number; icono?: string | null; color?: string | null; nota?: string }

/** Comparación en barras pequeñas (principales categorías, subgrupos). */
export function BarrasComparativas({ barras, etiqueta, onElegir }: { barras: Barra[]; etiqueta: string; onElegir?: (id: string) => void }) {
  const maximo = Math.max(1, ...barras.map((b) => b.valor))
  if (!barras.length) return <p className="text-sm text-muted">Sin gastos que comparar.</p>
  return (
    <ul aria-label={etiqueta} className="grid gap-x-4 gap-y-1.5 md:grid-cols-2">
      {barras.map((b) => {
        const contenido = (
          <>
            <IconoColor icono={b.icono} color={b.color} className="size-8" />
            <span className="min-w-0">
              <span className="flex justify-between gap-2 text-sm"><span className="truncate font-medium">{b.nombre}</span><span className="num shrink-0 font-semibold">{formatSoles(b.valor)}</span></span>
              <span aria-hidden="true" className="mt-1 block h-1.5 overflow-hidden rounded-full bg-surface-2"><span className="block h-full rounded-full transition-[width] duration-500 motion-reduce:transition-none" style={{ width: `${(b.valor / maximo) * 100}%`, background: colorVar(b.color || 'pri') }} /></span>
              {b.nota && <span className="block text-xs text-muted">{b.nota}</span>}
            </span>
          </>
        )
        const clase = 'grid w-full min-w-0 grid-cols-[2rem_minmax(0,1fr)] items-center gap-2 rounded-lg px-1 py-1 text-left'
        return <li key={b.id}>{onElegir ? <button type="button" onClick={() => onElegir(b.id)} className={cn(clase, 'hover:bg-surface-2')}>{contenido}</button> : <div className={clase}>{contenido}</div>}</li>
      })}
    </ul>
  )
}

/** Variación con icono y palabra: nunca depende solo del color. */
export function Tendencia({ delta, texto }: { delta: number | null; texto: string }) {
  if (delta === null) return <span className="text-xs text-muted">{texto}</span>
  const Icono = delta > 0 ? ArrowUpRight : delta < 0 ? ArrowDownRight : Minus
  return (
    <span className={cn('inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-semibold', delta > 0 ? 'bg-bad-soft text-bad' : delta < 0 ? 'bg-ok-soft text-ok' : 'bg-surface-2 text-muted')}>
      <Icono className="size-3.5" aria-hidden="true" /><span className="sr-only">{delta > 0 ? 'Sube' : delta < 0 ? 'Baja' : 'Igual'} </span>{texto}
    </span>
  )
}

/** Selección local que se descarta sola cuando cambia la firma (filtros o período): nunca queda un detalle de otro contexto. */
export function useSeleccion<T>(firma: string, vacio: T): [T, (v: T) => void] {
  const [s, set] = useState({ firma, valor: vacio })
  return [s.firma === firma ? s.valor : vacio, (valor: T) => set({ firma, valor })]
}

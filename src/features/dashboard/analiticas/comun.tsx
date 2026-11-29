import { X } from 'lucide-react'
import type { ComponentType, MouseEvent, ReactNode } from 'react'
import { IconoAcento, type Acento } from '@/components/ui/Acento'
import { Button } from '@/components/ui/Button'
import { cn } from '@/lib/cn'

/** Tarjeta de las nuevas analíticas: icono de color, título, descripción y controles. */
export function Seccion({ titulo, descripcion, icono, acento, derecha, children }: { titulo: string; descripcion?: ReactNode; icono: ComponentType<{ className?: string }>; acento: Acento; derecha?: ReactNode; children: ReactNode }) {
  return (
    <section aria-label={titulo} className="anim-pop flex min-w-0 flex-col gap-3 rounded-2xl border border-line bg-surface p-4 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <IconoAcento icono={icono} acento={acento} size="md" />
          <div className="min-w-0">
            <h2 className="font-display text-base font-bold">{titulo}</h2>
            {descripcion && <p className="text-xs text-muted">{descripcion}</p>}
          </div>
        </div>
        {derecha}
      </div>
      {children}
    </section>
  )
}

export function Segmentado<T extends string>({ etiqueta, valor, opciones, onCambio }: { etiqueta: string; valor: T; opciones: { id: T; nombre: string; inactivo?: string }[]; onCambio: (v: T) => void }) {
  return (
    <div role="group" aria-label={etiqueta} className="inline-flex flex-wrap gap-0.5 rounded-lg bg-surface-2 p-0.5">
      {opciones.map((o) => (
        <button key={o.id} type="button" aria-pressed={valor === o.id} disabled={Boolean(o.inactivo)} title={o.inactivo} onClick={() => onCambio(o.id)}
          className={cn('min-h-8 rounded-md px-3 text-xs font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50', valor === o.id ? 'bg-surface text-pri shadow-sm' : 'text-muted enabled:hover:text-fg')}>
          {o.nombre}
        </button>
      ))}
    </div>
  )
}

/** Detalle que se abre bajo un gráfico; se cierra con el botón o con Escape. */
export function PanelDetalle({ titulo, onCerrar, textoCerrar = 'Cerrar detalle', children }: { titulo: string; onCerrar: () => void; textoCerrar?: string; children: ReactNode }) {
  return (
    // La región solo escucha Escape; las acciones siguen disponibles con botones.
    <div role="region" aria-label={titulo} onKeyDown={(e) => { if (e.key === 'Escape' && !e.defaultPrevented) { e.stopPropagation(); onCerrar() } }} className="anim-pop flex min-w-0 flex-col gap-3 rounded-xl border border-pri/40 bg-surface p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-display text-sm font-bold" aria-live="polite">{titulo}</h3>
        <Button variant="secondary" onClick={onCerrar}><X className="size-4" aria-hidden="true" />{textoCerrar}</Button>
      </div>
      {children}
    </div>
  )
}

export function Marca({ color, texto }: { color: string; texto: string }) {
  return <span className="inline-flex items-center gap-1.5 text-xs text-muted"><span aria-hidden="true" className="size-3 rounded-sm" style={{ background: color }} />{texto}</span>
}

/**
 * Elemento del eje X bajo el clic o el toque, calculado sobre el área del gráfico: no depende de que antes haya habido un movimiento del cursor
 * (en una pantalla táctil no lo hay). `bandas`: barras; `puntos`: líneas y áreas.
 */
export function elementoPulsado<T>(e: MouseEvent<HTMLElement>, datos: T[], eje: 'bandas' | 'puntos'): T | undefined {
  const area = e.currentTarget.querySelector('.recharts-cartesian-grid')?.getBoundingClientRect()
  if (!area || !area.width || e.clientX < area.left - 8 || e.clientX > area.right + 8) return undefined
  const parte = (e.clientX - area.left) / area.width
  const i = eje === 'bandas' ? Math.floor(parte * datos.length) : Math.round(parte * (datos.length - 1))
  return datos[Math.min(datos.length - 1, Math.max(0, i))]
}


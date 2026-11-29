import type { ComponentType } from 'react'
import { claseAcento, IconoAcento, type Acento } from '@/components/ui/Acento'
import { Skeleton } from '@/components/ui/States'
import { cn } from '@/lib/cn'

/**
 * Estructura ÚNICA de las tarjetas de indicadores: etiqueta (reserva dos líneas junto al icono), importe y nota, en las mismas posiciones y con el
 * mismo tamaño en las cuatro, sea cual sea el largo del valor. El tamaño del importe depende solo del ancho de la tarjeta. El acento colorea el
 * fondo y el icono; la cifra usa siempre el color de texto principal (`text-valor`).
 */
const MARCO = '@container relative flex min-w-0 flex-col gap-1 rounded-2xl border px-5 py-4'

export function TarjetaKpi({ etiqueta, valor, nota, icono, acento }: { etiqueta: string; valor: string; nota: string; icono: ComponentType<{ className?: string }>; acento: Acento }) {
  return (
    <div data-kpi className={cn(claseAcento(acento), MARCO, 'border-[var(--a-bd)] bg-gradient-to-br from-[var(--a-soft)] to-surface')}>
      <span className="flex min-h-10 items-center pr-12 text-sm font-medium leading-5 text-muted">{etiqueta}</span>
      <span className="num flex min-h-[2.25rem] items-center break-words text-[clamp(1.25rem,9cqi,1.7rem)] font-semibold leading-tight text-valor [overflow-wrap:anywhere]">{valor}</span>
      <span className="break-words text-xs text-muted">{nota}</span>
      <IconoAcento icono={icono} acento={acento} size="md" className="absolute right-4 top-4" />
    </div>
  )
}

export function TarjetaKpiSkeleton() {
  return (
    <div className={cn(MARCO, 'border-line bg-surface')}>
      <div className="flex min-h-10 items-center"><Skeleton className="h-3.5 w-28" /></div>
      <div className="flex min-h-[2.25rem] items-center"><Skeleton className="h-7 w-36 max-w-full" /></div>
      <Skeleton className="h-3 w-24" />
      <Skeleton className="absolute right-4 top-4 size-10 rounded-xl" />
    </div>
  )
}

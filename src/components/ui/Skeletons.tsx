import type { ReactNode } from 'react'
import { cn } from '@/lib/cn'
import { Skeleton } from './States'

/**
 * Esqueletos de carga: reproducen la distribución del contenido que va a aparecer, para que no haya saltos al sustituirlos. Se muestran solo con las
 * señales reales de las consultas (sin temporizadores). La animación se detiene con «reducir movimiento» (ver `Skeleton`).
 */
export function Cargando({ etiqueta, className, children }: { etiqueta: string; className?: string; children: ReactNode }) {
  return (
    <div role="status" aria-label={etiqueta} aria-busy="true" className={cn('flex w-full min-w-0 flex-col gap-4', className)}>
      <span className="sr-only">{etiqueta}…</span>
      {children}
    </div>
  )
}

const veces = (n: number) => Array.from({ length: n }, (_, i) => i)

export function SkTexto({ lineas = 2, className }: { lineas?: number; className?: string }) {
  return <div className={cn('flex flex-col gap-2', className)}>{veces(lineas).map((i) => <Skeleton key={i} className={cn('h-3.5', i === lineas - 1 && lineas > 1 ? 'w-2/3' : 'w-full')} />)}</div>
}

export function SkTitulo({ className }: { className?: string }) {
  return <Skeleton className={cn('h-6 w-48 max-w-full', className)} />
}

/** Barra de filtros o pestañas. */
export function SkFiltros({ n = 4 }: { n?: number }) {
  return <div className="flex flex-wrap gap-2 rounded-xl border border-line bg-surface p-3">{veces(n).map((i) => <Skeleton key={i} className="h-9 min-w-28 flex-1" />)}</div>
}

/** Tarjetas de resumen: etiqueta, importe y nota. */
export function SkResumen({ n = 4, className }: { n?: number; className?: string }) {
  return (
    <div className={cn('grid gap-3 sm:grid-cols-2 lg:grid-cols-4', className)}>
      {veces(n).map((i) => (
        <div key={i} className="flex min-w-0 flex-col gap-2 rounded-xl border border-line bg-surface p-4">
          <Skeleton className="h-3.5 w-24" /><Skeleton className="h-7 w-32 max-w-full" /><Skeleton className="h-3 w-20" />
        </div>
      ))}
    </div>
  )
}

/** Filas de movimientos o elementos: icono, dos líneas e importe. */
export function SkFilas({ n = 6, className }: { n?: number; className?: string }) {
  return (
    <div className={cn('flex flex-col divide-y divide-line overflow-hidden rounded-xl border border-line bg-surface', className)}>
      {veces(n).map((i) => (
        <div key={i} className="flex h-[68px] items-center gap-3 px-3.5">
          <Skeleton className="size-9 shrink-0 rounded-lg" />
          <div className="flex min-w-0 flex-1 flex-col gap-2"><Skeleton className={cn('h-3.5', i % 2 ? 'w-2/5' : 'w-3/5')} /><Skeleton className="h-3 w-1/4" /></div>
          <Skeleton className="h-4 w-20 shrink-0" />
        </div>
      ))}
    </div>
  )
}

/** Tabla: cabecera y filas. */
export function SkTabla({ filas = 8 }: { filas?: number }) {
  return (
    <div className="flex flex-col gap-2">
      <div className="flex gap-4 rounded-xl border border-line bg-surface-2/70 px-4 py-3">{veces(4).map((i) => <Skeleton key={i} className="h-3 flex-1" />)}</div>
      <SkFilas n={filas} />
    </div>
  )
}

/** Tarjetas en cuadrícula (eventos, plantillas de fondos). */
export function SkTarjetas({ n = 3, alto = 'h-64' }: { n?: number; alto?: string }) {
  return (
    <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
      {veces(n).map((i) => (
        <div key={i} className={cn('flex flex-col gap-4 rounded-xl border border-line bg-surface p-4', alto)}>
          <div className="flex gap-3"><Skeleton className="size-11 shrink-0 rounded-xl" /><SkTexto className="flex-1" /></div>
          <div className="grid grid-cols-2 gap-3">{veces(4).map((j) => <Skeleton key={j} className="h-9" />)}</div>
          <Skeleton className="mt-auto h-2.5 rounded-full" />
        </div>
      ))}
    </div>
  )
}

/** Gráfico de ejes: reserva el área y simula barras. */
export function SkGrafico({ alto = 'h-72' }: { alto?: string }) {
  const barras = [35, 55, 40, 70, 50, 80, 45, 62, 30, 58, 74, 48]
  return (
    <div className={cn('flex items-end gap-2 border-b border-l border-line pb-px pl-2', alto)}>
      {barras.map((h, i) => <div key={i} aria-hidden="true" className="flex-1 animate-pulse rounded-t-sm bg-surface-2 motion-reduce:animate-none" style={{ height: `${h}%` }} />)}
    </div>
  )
}

export function SkFormulario({ campos = 4, columnas = true }: { campos?: number; columnas?: boolean }) {
  return (
    <div className={cn('grid gap-4', columnas && 'sm:grid-cols-2')}>
      {veces(campos).map((i) => <div key={i} className="flex flex-col gap-2"><Skeleton className="h-3.5 w-24" /><Skeleton className="h-9" /></div>)}
    </div>
  )
}

/** Perfil: foto y campos. */
export function SkPerfil() {
  return (
    <>
      <div className="flex items-center gap-4"><Skeleton className="size-16 shrink-0 rounded-full" /><SkTexto className="w-48" /></div>
      <SkFormulario />
      <Skeleton className="h-9 w-40" />
    </>
  )
}

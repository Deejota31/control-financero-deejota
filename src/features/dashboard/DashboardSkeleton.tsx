import { Skeleton } from '@/components/ui/States'
import { Cargando, SkFilas, SkGrafico, SkTitulo } from '@/components/ui/Skeletons'
import { TarjetaKpiSkeleton } from './TarjetaKpi'

/** Misma distribución que el Dashboard cargado: indicadores, presupuesto consolidado, gráficos temporales, dona y ranking. */
export function DashboardSkeleton() {
  return (
    <Cargando etiqueta="Cargando dashboard">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">{[0, 1, 2, 3].map((i) => <TarjetaKpiSkeleton key={i} />)}</div>
      <div className="overflow-hidden rounded-2xl border border-line bg-surface">
        <div className="flex items-center justify-between gap-3 border-b border-line bg-surface-2 px-5 py-4"><Skeleton className="h-6 w-56 max-w-full bg-surface-3" /><Skeleton className="h-6 w-28 rounded-full bg-surface-3" /></div>
        <div className="flex flex-col gap-4 p-4">
          <div className="grid gap-4 rounded-xl border border-line p-4 sm:grid-cols-2 xl:grid-cols-4">{[0, 1, 2, 3].map((i) => <div key={i} className="flex flex-col gap-2"><Skeleton className="h-3 w-32 max-w-full" /><Skeleton className="h-7 w-36 max-w-full" /></div>)}</div>
          <Skeleton className="h-3.5 rounded-full" />
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">{[0, 1, 2, 3, 4, 5, 6, 7].map((i) => <Skeleton key={i} className="h-[4.5rem] rounded-xl" />)}</div>
        </div>
      </div>
      <div className="flex flex-col gap-3 rounded-xl border border-line bg-surface p-4"><SkTitulo />
        <div className="flex flex-wrap gap-2">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-6 w-36 rounded-full" />)}</div>
        <SkGrafico alto="h-72" />
        <div className="flex flex-wrap justify-center gap-5">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-3 w-24" />)}</div>
        <SkGrafico alto="h-36" />
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="flex flex-col items-center gap-4 rounded-xl border border-line bg-surface p-4"><SkTitulo className="self-start" /><Skeleton className="size-44 rounded-full" /></div>
        <div className="flex flex-col gap-3 rounded-xl border border-line bg-surface p-4"><SkTitulo /><SkFilas n={4} /></div>
      </div>
    </Cargando>
  )
}

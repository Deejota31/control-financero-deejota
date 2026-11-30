/** Esqueletos con la forma de cada pestaña; se muestran solo mientras las consultas están en curso. */
import type { ReactNode } from 'react'
import { Cargando, SkFilas, SkGrafico, SkResumen, SkTitulo } from '@/components/ui/Skeletons'
import { Skeleton } from '@/components/ui/States'

const veces = (n: number) => Array.from({ length: n }, (_, i) => i)
const Marco = ({ children }: { children: ReactNode }) => <div className="flex min-w-0 flex-col gap-3 rounded-2xl border border-line bg-surface p-4"><SkTitulo />{children}</div>
const Chips = () => <div className="flex flex-wrap justify-center gap-2">{veces(3).map((i) => <Skeleton key={i} className="h-14 w-40" />)}</div>

export function SkHistorico() {
  return (
    <Cargando etiqueta="Cargando histórico">
      <Marco><SkGrafico /><Chips /></Marco>
      <Marco><SkGrafico /><Chips /></Marco>
      <Marco><div className="flex flex-wrap justify-center gap-2">{veces(6).map((i) => <Skeleton key={i} className="h-9 w-20 rounded-full" />)}</div><SkGrafico alto="h-80" /><SkFilas n={4} /></Marco>
    </Cargando>
  )
}

export function SkAnalisis() {
  return (
    <Cargando etiqueta="Cargando análisis">
      <Marco><SkResumen /><div className="mx-auto grid w-full max-w-5xl grid-cols-7 gap-1 sm:gap-1.5">{veces(35).map((i) => <Skeleton key={i} className="h-14 sm:h-[4.75rem]" />)}</div></Marco>
      <Marco><div className="grid h-[400px] grid-cols-6 grid-rows-4 gap-1.5"><Skeleton className="col-span-3 row-span-4" /><Skeleton className="col-span-2 row-span-2" /><Skeleton className="row-span-2" /><Skeleton className="col-span-2 row-span-2" /><Skeleton className="row-span-2" /></div></Marco>
      <SkFilas n={5} />
    </Cargando>
  )
}

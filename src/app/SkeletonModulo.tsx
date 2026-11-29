import { Cargando, SkFilas, SkFiltros, SkPerfil, SkResumen, SkTabla, SkTarjetas, SkTitulo } from '@/components/ui/Skeletons'
import { DashboardSkeleton } from '@/features/dashboard/DashboardSkeleton'

/** Mientras se descarga el código de un módulo se muestra ya la forma de esa pantalla. */
export function SkeletonModulo({ ruta }: { ruta: string }) {
  if (ruta === '/') return <DashboardSkeleton />
  const base = ruta.split('/')[1]
  return (
    <Cargando etiqueta="Cargando módulo">
      {base === 'gastos' ? <><SkFiltros n={5} /><SkTabla /></>
        : base === 'fondos' ? <><SkFiltros n={3} /><SkResumen n={3} className="lg:grid-cols-3" /><SkFilas n={4} /></>
          : base === 'eventos' ? <><SkFiltros n={3} /><SkTarjetas alto="h-80" /></>
            : base === 'catalogo' ? <><SkFiltros n={4} /><SkFilas n={7} /></>
              : base === 'configuracion' ? <><SkFiltros n={6} /><div className="flex flex-col gap-4 rounded-xl border border-line bg-surface p-5"><SkTitulo /><SkPerfil /></div></>
                : <><SkTitulo /><SkFilas /></>}
    </Cargando>
  )
}

import { useEffect } from 'react'
import { Cargando, SkFilas } from '@/components/ui/Skeletons'
import { ErrorState } from '@/components/ui/States'
import { filtrarMovimientos, type FiltrosMovimiento } from '@/domain/analiticas'
import type { Catalogo } from '@/features/catalogo/useCatalogo'
import { useGastosRango } from '@/features/gastos/useGastosRango'
import { formatFechaLarga } from '@/lib/format'
import { PanelDetalle } from './comun'
import { TablaMovimientos } from './TablaMovimientos'

/** Gastos del día elegido con los mismos filtros del panel: el total coincide con la barra de ese día. */
export function DetalleDia({ dia, filtros, catalogo, formato, onLimpiar }: { dia: string; filtros: FiltrosMovimiento; catalogo: Catalogo; formato: string; onLimpiar: () => void }) {
  const q = useGastosRango(dia, dia, { incluirAnulados: true })
  // Escape quita el día, salvo que haya un diálogo o un desplegable abierto que ya lo use.
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => { if (e.key === 'Escape' && !e.defaultPrevented && !document.querySelector('[role="dialog"], [role="listbox"]')) onLimpiar() }
    window.addEventListener('keydown', tecla)
    return () => window.removeEventListener('keydown', tecla)
  }, [onLimpiar])
  return (
    <PanelDetalle titulo={`Gastos del ${formatFechaLarga(dia)}`} onCerrar={onLimpiar} textoCerrar="Limpiar día">
      {q.isError ? <ErrorState message="No se pudieron cargar los gastos del día." onRetry={() => void q.refetch()} />
        : q.isPending ? <Cargando etiqueta="Cargando gastos del día"><SkFilas n={3} /></Cargando>
          : <TablaMovimientos key={dia} filas={filtrarMovimientos(q.data, { ...filtros, dia }).map((gasto) => ({ gasto }))} catalogo={catalogo} formato={formato} etiqueta="Gastos del día" vacio="Sin gastos registrados" />}
    </PanelDetalle>
  )
}

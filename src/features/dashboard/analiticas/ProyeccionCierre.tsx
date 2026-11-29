import { Gauge, ReceiptText, Scale, ShieldCheck, Telescope } from 'lucide-react'
import type { Proyeccion } from '@/domain/proyeccion'
import { cn } from '@/lib/cn'
import { formatSoles } from '@/lib/format'
import { Seccion } from './comun'
import { Indicadores } from './piezas'

/** Comparación visual del cierre de un mes en curso: gasto observado, estimación, referencia lineal y presupuesto. */
export function ProyeccionCierre({ p, presupuesto, etiquetaPeriodo }: { p: Proyeccion; presupuesto: number | null; etiquetaPeriodo: string }) {
  const barras = [
    { nombre: 'Gasto real', valor: p.real, color: 'var(--chart-series-1)', estimado: false },
    { nombre: 'Estimación de cierre', valor: p.ajustada, color: 'var(--chart-series-5)', estimado: true },
    { nombre: 'Lineal simple (no fiable)', valor: p.lineal, color: 'var(--chart-series-8)', estimado: true },
    { nombre: 'Presupuesto del mes', valor: presupuesto, color: 'var(--chart-series-2)', estimado: false },
  ]
  const maximo = Math.max(1, ...barras.map((b) => b.valor ?? 0))
  const dif = p.diferenciaVsPresupuesto
  return (
    <Seccion titulo="Proyección comparada" descripcion={`${etiquetaPeriodo} · ${p.componentes.diasTranscurridos} días transcurridos, ${p.componentes.diasRestantes} por delante`} icono={Telescope} acento="amber">
      <ul className="flex flex-col gap-2.5">
        {barras.map((b) => (
          <li key={b.nombre} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 text-sm">
            <span className="text-muted">{b.nombre}</span>
            <span className="num font-semibold text-valor">{b.valor === null ? (b.estimado ? 'Datos insuficientes' : 'Sin presupuesto') : formatSoles(b.valor)}</span>
            <span aria-hidden="true" className="col-span-2 h-3 overflow-hidden rounded-full bg-surface-2">
              <span className={cn('block h-full rounded-full transition-[width] duration-700 motion-reduce:transition-none', b.estimado && 'opacity-80')} style={{ width: `${((b.valor ?? 0) / maximo) * 100}%`, background: b.estimado ? `repeating-linear-gradient(45deg, ${b.color} 0 6px, color-mix(in srgb, ${b.color} 55%, transparent) 6px 12px)` : b.color }} />
            </span>
          </li>
        ))}
      </ul>
      <Indicadores etiqueta="Detalle de la estimación" datos={[
        { etiqueta: 'Ritmo diario variable', valor: p.componentes.tasaDiariaVariable === null ? '—' : formatSoles(p.componentes.tasaDiariaVariable), icono: Gauge },
        { etiqueta: 'Pagos pendientes estimados', valor: p.ajustada === null ? '—' : formatSoles(p.componentes.compromisosPendientes), icono: ReceiptText, acento: 'sky' },
        { etiqueta: 'Frente al presupuesto', valor: dif === null ? '—' : dif > 0 ? `Superaría en ${formatSoles(dif)}` : `Quedarían ${formatSoles(-dif)}`, icono: Scale, acento: dif !== null && dif > 0 ? 'red' : 'green' },
        { etiqueta: 'Confianza', valor: p.confiabilidad === 'con-historial' ? 'Con historial' : p.confiabilidad === 'preliminar' ? 'Preliminar' : 'Insuficiente', icono: ShieldCheck, acento: 'amber' },
      ]} />
      <p role="note" className="rounded-lg bg-warn-soft px-3 py-2 text-xs text-warn">Es una estimación, no una predicción garantizada. {p.motivo || p.modelo}</p>
    </Seccion>
  )
}

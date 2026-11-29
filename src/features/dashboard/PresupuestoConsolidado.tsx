import { ArrowRightLeft, Ban, CalendarDays, Hash, PiggyBank, Percent, ReceiptText, TriangleAlert, WalletCards } from 'lucide-react'
import type { ComponentType, ReactNode } from 'react'
import { Link } from 'react-router'
import { claseAcento, IconoAcento, type Acento } from '@/components/ui/Acento'
import { AyudaInfo } from '@/components/ui/Hint'
import { geometriaBarra, type ResumenPresupuesto } from '@/domain/presupuesto'
import { cn } from '@/lib/cn'
import { formatSoles } from '@/lib/format'
import { formatOriginal, formatTasa } from '@/domain/moneda'
import { formatFecha } from '@/lib/format'

const ESTADO: Record<ResumenPresupuesto['estado'], { etiqueta: string; relleno: string }> = {
  'sin-presupuesto': { etiqueta: 'Sin presupuesto', relleno: 'from-slate-400 to-slate-500' },
  ok: { etiqueta: 'En curso', relleno: 'from-[var(--barra-ok-a)] to-[var(--barra-ok-b)]' },
  casi: { etiqueta: 'Casi agotado', relleno: 'from-[var(--barra-aviso-a)] to-[var(--barra-aviso-b)]' },
  agotado: { etiqueta: 'Agotado', relleno: 'from-[var(--barra-aviso-a)] to-[var(--barra-aviso-b)]' },
  excedido: { etiqueta: 'Excedido', relleno: 'from-[var(--barra-ok-a)] to-[var(--barra-ok-b)]' },
}

const Chip = ({ children, className }: { children: ReactNode; className?: string }) => (
  <span className={cn('inline-flex items-center gap-1.5 rounded-full border border-white/25 bg-white/15 px-3 py-1 text-xs font-semibold text-white', className)}>{children}</span>
)

function Metrica({ etiqueta, valor, nota, alerta }: { etiqueta: string; valor: string; nota?: string; alerta?: boolean }) {
  return (
    <div className="flex min-w-0 flex-col gap-0.5 px-5 py-4">
      <span className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-muted">{etiqueta}{alerta && <TriangleAlert className="size-3.5 shrink-0 text-bad" aria-hidden="true" />}</span>
      <span className="num text-2xl font-semibold leading-tight text-valor">{valor}</span>
      {nota && <span className="text-xs text-muted">{nota}</span>}
    </div>
  )
}

function Tile({ icono, acento, etiqueta, valor, ayuda, alerta }: { icono: ComponentType<{ className?: string }>; acento: Acento; etiqueta: string; valor: ReactNode; ayuda: string; alerta?: boolean }) {
  return (
      <div className={cn(claseAcento(acento), 'flex min-w-0 flex-col gap-2 rounded-xl border bg-surface p-3 sm:flex-row sm:items-center sm:gap-3', alerta ? 'border-[var(--a-bd)] bg-[var(--a-soft)]' : 'border-line')}>
        <IconoAcento icono={icono} acento={acento} size="md" className="hidden sm:grid" />
        <div className="min-w-0">
          <div className="flex items-start gap-1"><p className="break-words text-xs font-medium leading-tight text-muted">{etiqueta}</p><AyudaInfo label={`Información: ${etiqueta}`} className="-mt-2 -mr-2 size-8">{ayuda}</AyudaInfo></div>
          <p className="num break-words text-base font-semibold leading-snug text-valor sm:text-lg">{valor}</p>
        </div>
      </div>
  )
}

export function PresupuestoConsolidado({ r, etiquetaPeriodo }: { r: ResumenPresupuesto; etiquetaPeriodo: string }) {
  const e = ESTADO[r.estado]
  const g = geometriaBarra(r.asignado, r.imputado)
  const excede = r.exceso > 0
  const anchoRelleno = Math.min(g.consumidoPct, g.limitePct || g.consumidoPct)
  // Sin importe asignado no existe un porcentaje de consumo (sería dividir entre cero): se dice «Sin presupuesto», que no es lo mismo que «Agotado».
  const sinBase = r.asignado === null || r.asignado <= 0
  const porcentaje = sinBase || r.consumoPct === null ? '—' : `${r.consumoPct.toFixed(1)} %`
  const textoBarra =
    r.asignado === null
      ? 'Sin presupuesto asignado en este período.'
      : `${sinBase ? 'Sin presupuesto asignado.' : `${porcentaje} consumido.`} ${excede ? `Excede el presupuesto en ${formatSoles(r.exceso)}.` : `Disponible ${formatSoles(r.disponible ?? 0)}.`}`
  const acentoConsumo: Acento = r.estado === 'excedido' ? 'red' : r.estado === 'casi' || r.estado === 'agotado' ? 'amber' : 'indigo'

  return (
    <section aria-label="Presupuesto consolidado" className="overflow-hidden rounded-2xl border border-line bg-surface shadow-sm">
      <header className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 text-white md:px-6" style={{ background: 'linear-gradient(110deg, var(--grad-a), var(--grad-b) 55%, var(--grad-c))' }}>
        <div className="flex items-center gap-3">
          <span className="hidden size-11 place-items-center rounded-xl border border-white/25 bg-white/15 min-[440px]:grid"><WalletCards className="size-5" aria-hidden="true" /></span>
          <div>
            <div className="flex items-center gap-1.5">
              <h2 className="font-display text-lg font-bold">Presupuesto consolidado</h2>
              <AyudaInfo label="Cómo se calcula el presupuesto consolidado" className="text-white hover:bg-white/15 hover:text-white">Suma lo asignado a los fondos activos del período. Disponible = asignado − gasto imputado a fondos. Los filtros de los gráficos no reparten el presupuesto.</AyudaInfo>
            </div>
            <p className="text-sm text-white/80">{etiquetaPeriodo}</p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Chip>{e.etiqueta}</Chip>
          <Chip>{r.fondosActivos} {r.fondosActivos === 1 ? 'fondo activo' : 'fondos activos'}</Chip>
          {excede && <Chip className="border-white bg-white text-[var(--bad-sobre-blanco)]"><TriangleAlert className="size-3.5" aria-hidden="true" /> Excedente de {formatSoles(r.exceso)}</Chip>}
        </div>
      </header>

      <div className="flex flex-col gap-4 p-4">
        {r.asignado === null && (
          <div role="note" className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-dashed border-line px-4 py-3 text-sm">
            <p><span className="font-medium">No hay presupuesto asignado a fondos activos en este período.</span> <span className="text-muted">Asigna importes a tus fondos para ver lo disponible.</span></p>
            <Link to="/fondos" className="font-semibold text-pri underline">Ir a Fondos</Link>
          </div>
        )}
        {r.asignado === null && <div aria-hidden="true" className="h-3.5 rounded-full bg-surface-2 ring-1 ring-inset ring-line" />}
        <div className="grid divide-y divide-line rounded-xl border border-line bg-surface-2/40 sm:grid-cols-2 sm:divide-y-0 xl:grid-cols-4 xl:divide-x">
          <Metrica etiqueta="Presupuesto asignado" valor={formatSoles(r.asignado ?? 0)} />
          <Metrica etiqueta="Gastado del período" valor={formatSoles(r.gastado)} nota={`Imputado a fondos: ${formatSoles(r.imputado)}`} />
          <Metrica etiqueta="Disponible consolidado" valor={formatSoles(r.disponible ?? 0)} alerta={excede} />
          <Metrica etiqueta="Exceso sobre el presupuesto" valor={formatSoles(excede ? r.exceso : 0)} alerta={excede} />
        </div>
        {r.asignado !== null && (
          <>
            {r.usd && (
              <div role="status" data-usd className="flex flex-col gap-1 rounded-xl border border-line bg-surface-2/40 px-4 py-3 text-sm">
                <p className="num">
                  <b>Por moneda:</b> fondos en soles <b>{formatSoles(r.usd.presupuestoPen)}</b> · fondos en dólares <b>{formatOriginal(r.usd.presupuestoUsd, 'USD')}</b>
                  <span className="text-muted"> (consumido {formatOriginal(r.usd.consumidoUsd, 'USD')} · disponible {formatOriginal(r.usd.saldoUsd, 'USD')})</span>
                </p>
                {r.usd.valorizado && r.usd.tasas.length > 0 ? (
                  <p className="num flex flex-wrap items-center gap-x-1 text-xs text-muted">
                    Total referencial en soles: los fondos en dólares se valoran a S/ {formatTasa(r.usd.tasas[r.usd.tasas.length - 1].tasa)} por US$ ({r.usd.tasas[r.usd.tasas.length - 1].fuente === 'BCRP:PD04640PD' ? 'BCRP' : r.usd.tasas[r.usd.tasas.length - 1].fuente}, cotización del {formatFecha(r.usd.tasas[r.usd.tasas.length - 1].fecha_referencia)}). No es dinero depositado.
                    <AyudaInfo label="Cómo se valoran los fondos en dólares" className="size-7">
                      Los presupuestos y saldos en dólares se convierten solo para este total, con la última cotización de cada período; los saldos de cada fondo siguen en dólares y no cambian con el tipo de cambio. Los gastos conservan la tasa con la que se registraron
                      {r.diferenciaCambiaria !== 0 ? `, por eso «asignado − gastado» y el disponible difieren en ${formatSoles(Math.abs(r.diferenciaCambiaria))} (diferencia cambiaria)` : ''}.
                    </AyudaInfo>
                  </p>
                ) : (
                  <p className="text-xs font-medium text-warn">Sin cotización disponible para valorar los fondos en dólares: el total en soles incluye solo los fondos en soles.</p>
                )}
                {r.usd.valorizado && r.diferenciaCambiaria !== 0 && <p className="num text-xs text-muted">Diferencia cambiaria: <b className="text-fg">{r.diferenciaCambiaria > 0 ? '+' : '−'}{formatSoles(Math.abs(r.diferenciaCambiaria))}</b></p>}
              </div>
            )}

            <div>
              <div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 text-sm">
                <span className="num">Consumido <b className="text-valor">{formatSoles(r.imputado)}</b> · <b className="text-valor">{porcentaje}</b></span>
                <span className="num flex items-center gap-1.5 font-semibold text-valor">{excede && <TriangleAlert className="size-3.5 text-bad" aria-hidden="true" />}{excede ? `Exceso ${formatSoles(r.exceso)}` : `Disponible ${formatSoles(r.disponible ?? 0)}`}</span>
              </div>
              <div className="relative pt-6">
                <div
                  role="progressbar"
                  aria-label="Consumo del presupuesto consolidado"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={Math.min(100, Math.round(r.consumoPct ?? 0))}
                  aria-valuetext={textoBarra}
                  className="relative h-3.5 overflow-hidden rounded-full bg-surface-2 ring-1 ring-inset ring-line"
                >
                  <div className={cn('absolute inset-y-0 left-0 rounded-full bg-gradient-to-r transition-[width] duration-500 ease-out', e.relleno)} style={{ width: `${anchoRelleno}%` }} />
                  {excede && (
                    <div
                      className="absolute inset-y-0 transition-[width] duration-500"
                      style={{ left: `${g.limitePct}%`, width: `${g.excesoPct}%`, backgroundImage: 'repeating-linear-gradient(45deg, rgba(255,255,255,.35) 0 4px, transparent 4px 8px), var(--barra-exceso)' }}
                    />
                  )}
                </div>
                <div className="pointer-events-none absolute bottom-[-4px] top-2" style={{ left: `${g.limitePct}%` }} aria-hidden="true">
                  <span className={cn('absolute top-0 whitespace-nowrap text-xs font-semibold text-fg', g.limitePct > 88 ? '-translate-x-full pr-1' : '-translate-x-1/2')}>Límite {formatSoles(r.asignado)}</span>
                  <span className="absolute inset-y-3.5 w-0.5 -translate-x-1/2 rounded bg-fg" />
                </div>
              </div>
              <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-xs text-muted" aria-label="Leyenda de la barra">
                <li className="inline-flex items-center gap-1.5"><span className={cn('size-2.5 rounded-sm bg-gradient-to-r', e.relleno)} /> Consumido</li>
                <li className="inline-flex items-center gap-1.5"><span className="size-2.5 rounded-sm bg-surface-2 ring-1 ring-line" /> Disponible</li>
                <li className="inline-flex items-center gap-1.5"><span className="h-3 w-0.5 rounded bg-fg" /> Límite presupuestario</li>
                {excede && <li className="inline-flex items-center gap-1.5"><span className="size-2.5 rounded-sm bg-bad" /> Exceso</li>}
              </ul>
            </div>
          </>
        )}

        {r.gastoFiltrado !== null && (
          <div role="status" className="flex flex-wrap items-start gap-3 rounded-xl border border-pri bg-pri-soft px-4 py-3 text-sm">
            <ReceiptText className="mt-0.5 size-4 shrink-0 text-pri" aria-hidden="true" />
            <p>
              <b>Gasto con filtros actuales: <span className="num">{formatSoles(r.gastoFiltrado)}</span></b>
              {r.porcentajeFiltradoDelGastado !== null && <> ({r.porcentajeFiltradoDelGastado.toFixed(1)} % del gastado del período)</>}.
              <span className="text-muted"> Presupuesto y disponible corresponden al período completo.</span>
            </p>
          </div>
        )}

        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4" role="list" aria-label="Indicadores complementarios">
          <div role="listitem" className="contents"><Tile icono={PiggyBank} acento="blue" etiqueta="Fondos activos" valor={r.fondosActivos} ayuda="Fondos habilitados que reciben gasto en el período." /></div>
          <div role="listitem" className="contents"><Tile icono={Ban} acento="slate" etiqueta="Fondos agotados" valor={r.fondosAgotados} ayuda="Fondos con presupuesto asignado cuyo disponible es exactamente cero." /></div>
          <div role="listitem" className="contents"><Tile icono={ArrowRightLeft} acento="orange" etiqueta="Con excedente" valor={r.fondosConExcedente} ayuda="Fondos específicos agotados cuyo exceso absorbió el Fondo General." /></div>
          <div role="listitem" className="contents"><Tile icono={TriangleAlert} acento="red" etiqueta="Fondos sobregirados" valor={r.fondosSobregirados} alerta={r.fondosSobregirados > 0} ayuda="Fondos que consumieron más de lo asignado (saldo negativo)." /></div>
          <div role="listitem" className="contents"><Tile icono={ReceiptText} acento="violet" etiqueta="Sin fondo asignable" valor={formatSoles(r.sinFondo)} alerta={r.sinFondo > 0} ayuda="Gasto del período que no quedó imputado a ningún fondo. Lo normal es S/ 0.00." /></div>
          <div role="listitem" className="contents"><Tile icono={Percent} acento={acentoConsumo} etiqueta="Consumo del presupuesto" valor={porcentaje} ayuda="Gasto imputado dividido entre el presupuesto asignado. Puede superar 100 %." /></div>
          <div role="listitem" className="contents"><Tile icono={CalendarDays} acento="sky" etiqueta="Promedio diario" valor={r.promedioDiario === null ? '—' : formatSoles(r.promedioDiario)} ayuda="Gasto con los filtros actuales entre los días transcurridos del rango." /></div>
          <div role="listitem" className="contents"><Tile icono={Hash} acento="teal" etiqueta="Promedio por movimiento" valor={r.promedioPorMovimiento === null ? '—' : formatSoles(r.promedioPorMovimiento)} ayuda="Gasto con los filtros actuales entre la cantidad de movimientos." /></div>
        </div>
      </div>
    </section>
  )
}

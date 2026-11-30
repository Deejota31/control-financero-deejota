import { Pill } from '@/components/ui/States'
import { porcentaje } from '@/domain/analiticas'
import { formatOriginal } from '@/domain/moneda'
import { cn } from '@/lib/cn'
import { colorVar } from '@/lib/icons'
import { formatSoles } from '@/lib/format'
import { IconoColor } from './piezas'
import type { PresupuestoMes } from './useAnaliticas'

/** Fondo con su icono y color, importes en su moneda, barra de uso y estado. */
export function TarjetaFondo({ fondo, icono, color, elegido, onElegir }: { fondo: PresupuestoMes['fondos'][number]; icono?: string | null; color?: string | null; elegido?: boolean; onElegir?: () => void }) {
  const moneda = fondo.moneda ?? 'PEN', d = (v: number) => (moneda === 'USD' ? formatOriginal(v, 'USD') : formatSoles(v))
  const asignado = Number(fondo.asignado), consumido = Number(fondo.consumido), saldo = Math.round((asignado - consumido) * 100) / 100
  const uso = porcentaje(consumido, asignado)
  const estado = saldo < 0 ? 'Excedido' : saldo === 0 && asignado > 0 ? 'Agotado' : 'Disponible'
  const css = colorVar(color || 'pri')
  const contenido = (
    <>
      <span className="flex items-center gap-2.5">
        <IconoColor icono={icono ?? 'wallet'} color={color} />
        <span className="min-w-0 flex-1 truncate text-sm font-bold">{fondo.nombre} <span className="text-xs font-semibold text-muted">{moneda}</span></span>
        <Pill tone={estado === 'Excedido' ? 'bad' : estado === 'Agotado' ? 'warn' : 'ok'}>{estado}</Pill>
      </span>
      <span className="flex items-center gap-2">
        <span role="progressbar" aria-label={`Uso de ${fondo.nombre}`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.min(100, Math.round(uso ?? 0))} className="block h-2.5 flex-1 overflow-hidden rounded-full bg-surface-2"><span className="block h-full rounded-full transition-[width] duration-700 motion-reduce:transition-none" style={{ width: `${Math.min(100, uso ?? (consumido > 0 ? 100 : 0))}%`, background: saldo < 0 ? 'var(--barra-exceso)' : css }} /></span>
        <span className="num w-14 text-right text-xs font-semibold">{uso === null ? '—' : `${uso.toFixed(1)}%`}</span>
      </span>
      <span className="num grid grid-cols-3 gap-2 text-xs text-muted">
        <span>Presupuesto<b className="block break-words text-sm text-valor">{d(asignado)}</b></span>
        <span>Consumido<b className="block break-words text-sm text-valor">{d(consumido)}</b></span>
        <span>{saldo < 0 ? 'Exceso' : 'Disponible'}<b className="block break-words text-sm text-valor">{d(Math.abs(saldo))}</b></span>
      </span>
    </>
  )
  const clase = cn('flex h-full w-full min-w-0 flex-col gap-2 rounded-lg border p-3 text-left', elegido ? 'border-pri bg-pri-soft' : 'border-line bg-surface')
  return onElegir
    ? <button type="button" aria-pressed={elegido} onClick={onElegir} className={cn(clase, 'transition motion-safe:hover:-translate-y-0.5 hover:shadow-md')}>{contenido}</button>
    : <div className={clase}>{contenido}</div>
}

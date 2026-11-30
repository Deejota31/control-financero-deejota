import { TriangleAlert } from 'lucide-react'
import { useState } from 'react'
import { Area, Bar, BarChart, CartesianGrid, ComposedChart, Line, Pie, PieChart, Rectangle, ReferenceLine, ResponsiveContainer, Sector, Tooltip, XAxis, YAxis } from 'recharts'
import { TooltipGrafico, TTAlerta, TTBarra, TTCabecera, TTMetrica, TTPrincipal } from '@/components/ui/TooltipGrafico'
import { saldoPresupuesto, type PuntoDiario, type ReferenciaPresupuesto } from '@/domain/dashboard'
import { cn } from '@/lib/cn'
import { elementoPulsado } from './analiticas/comun'
import { formatFecha, formatFechaLarga, formatMes, formatSoles, formatSolesCorto } from '@/lib/format'

const EJE = { fill: 'var(--chart-axis)', fontSize: 12 }

export type PuntoGrafico = PuntoDiario & { cantidad: number }

interface TooltipProps {
  active?: boolean
  payload?: { payload: PuntoGrafico }[]
  formato: string
  /** El ritmo ideal solo es comparable con el acumulado cuando no hay filtros cruzados. */
  mostrarIdeal: boolean
  /** Serie completa: sirve para calcular qué parte del mes representa el día. */
  serie: PuntoGrafico[]
  presupuesto?: ReferenciaPresupuesto | null
  /** Importe estimado al final del período; null si no hay proyección. */
  cierre?: number | null
}

/**
 * Tooltip de los gráficos temporales. Acumulado (variante A, evolución): fecha → acumulado y ritmo ideal → datos del día → diferencia.
 * Diario (A compacto): fecha → gasto del día como protagonista → movimientos, peso en el mes y acumulado.
 */
function TooltipDia({ active, payload, formato, mostrarIdeal, serie, variante, presupuesto = null, cierre = null }: TooltipProps & { variante: 'acumulado' | 'diario' }) {
  if (!active || !payload?.length) return null
  const p = payload[0].payload
  const mes = p.fecha.slice(0, 7)
  const totalMes = serie.filter((x) => x.fecha.startsWith(mes)).reduce((t, x) => t + x.gasto, 0)
  const nombreMes = formatMes(p.fecha).split(' ')[0]
  const pct = totalMes > 0 ? (p.gasto / totalMes) * 100 : null
  const dif = mostrarIdeal && p.acumulado !== null && p.ideal !== null ? p.acumulado - p.ideal : null
  const fechaLarga = formatFechaLarga(p.fecha)
  const delMes = pct !== null && <TTMetrica etiqueta={`% de ${nombreMes}`} valor={`${pct.toFixed(1)} % de ${formatSoles(totalMes)}`} />

  if (variante === 'diario') {
    return (
      <TooltipGrafico className="max-[420px]:w-60">
        <TTCabecera titulo={formatFecha(p.fecha, formato)} subtitulo={<span className="first-letter:uppercase">{fechaLarga.split(' ')[0]}</span>} />
        <TTPrincipal etiqueta="Gasto del día" valor={formatSoles(p.gasto)} />
        <div className="flex flex-col gap-1">
          <TTMetrica etiqueta="Movimientos" valor={p.cantidad} />
          {delMes}
          {pct !== null && <TTBarra pct={pct} />}
          {p.acumulado !== null && <TTMetrica etiqueta="Acumulado" valor={formatSoles(p.acumulado)} />}
        </div>
      </TooltipGrafico>
    )
  }
  const saldo = presupuesto && p.acumulado !== null ? saldoPresupuesto(p.acumulado, presupuesto.valor) : null
  return (
    <TooltipGrafico className="max-[420px]:w-60">
      <TTCabecera titulo={formatFecha(p.fecha, formato)} subtitulo={<span className="first-letter:uppercase">{fechaLarga.split(' ')[0]}</span>} />
      {p.acumulado !== null ? <TTPrincipal etiqueta="Acumulado" valor={formatSoles(p.acumulado)} /> : p.proyeccion !== null && <TTPrincipal etiqueta="Estimación a esta fecha" valor={formatSoles(p.proyeccion)} />}
      <div className="flex flex-col gap-1">
        {mostrarIdeal && p.ideal !== null && <TTMetrica etiqueta="Ritmo ideal" valor={formatSoles(p.ideal)} />}
        <TTMetrica etiqueta="Gasto del día" valor={formatSoles(p.gasto)} />
        <TTMetrica etiqueta="Movimientos" valor={p.cantidad} />
        {delMes}
        {presupuesto && <TTMetrica etiqueta={presupuesto.etiqueta} valor={formatSoles(presupuesto.valor)} />}
        {/* Con filtros no hay «restante»: el presupuesto es del total, no de lo filtrado. */}
        {saldo && !saldo.exceso && !presupuesto?.filtrado && <TTMetrica etiqueta="Presupuesto restante" valor={formatSoles(saldo.importe)} />}
        {cierre !== null && <TTMetrica etiqueta="Cierre estimado" valor={formatSoles(cierre)} />}
      </div>
      {saldo?.exceso && <TTAlerta tono="bad"><span className="inline-flex items-center gap-1.5"><TriangleAlert className="size-3.5 shrink-0 self-center" aria-hidden="true" />{presupuesto?.filtrado ? 'Lo filtrado supera el total' : 'Presupuesto superado'}</span><span className="num whitespace-nowrap font-semibold">{formatSoles(saldo.importe)}</span></TTAlerta>}
      {dif !== null && <TTAlerta tono={dif > 0 ? 'bad' : 'ok'}><span>{dif > 0 ? 'Por encima del ideal' : 'Por debajo del ideal'}</span><span className="num whitespace-nowrap font-semibold">{formatSoles(Math.abs(dif))}</span></TTAlerta>}
    </TooltipGrafico>
  )
}

const tickDia = (f: string) => String(Number(f.slice(8)))

/**
 * Marcas del eje de días: 1, 5, 10, 15, 20, 25 y el último día solo si queda a 3 días o más de la anterior (así no se superponen «25» y «28»).
 * Son fijas (no dependen del ancho): el eje se lee igual en 320 px que en 1920 px, con los mismos días en ambos gráficos.
 */
export function marcasDias(serie: { fecha: string }[]): string[] {
  const n = serie.length
  const dias = [1, 5, 10, 15, 20, 25].filter((d) => d <= n)
  if (n - (dias.at(-1) ?? 0) >= 3) dias.push(n)
  return dias.map((d) => serie[d - 1].fecha)
}

interface GraficoTemporalProps {
  serie: PuntoGrafico[]
  formato: string
  dia: string | null
  onDia: (fecha: string) => void
  mostrarIdeal: boolean
}

/** Sin ningún valor que dibujar, el eje Y necesita un rango propio para seguir mostrando la línea base en cero. */
const sinValores = (serie: PuntoGrafico[], claves: ('acumulado' | 'ideal' | 'proyeccion' | 'gasto')[]) => serie.every((p) => claves.every((k) => !p[k]))

export function GraficoAcumulado({ serie, formato, dia, onDia, mostrarIdeal, resumen, presupuesto, cierre }: GraficoTemporalProps & { resumen: string; presupuesto: ReferenciaPresupuesto | null; cierre: number | null }) {
  // Si el límite queda pegado al eje (gasto muy por encima), la etiqueta va sobre la línea y a la derecha, donde no tapa nada.
  const limiteAbajo = Boolean(presupuesto) && presupuesto!.valor < Math.max(0, ...serie.map((p) => Math.max(p.acumulado ?? 0, p.proyeccion ?? 0))) * 0.15
  return (
    <div role="img" aria-label={resumen} className="h-72 w-full" onClick={(e) => { const p = elementoPulsado(e, serie, 'puntos'); if (p) onDia(p.fecha) }}>
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart data={serie} margin={{ top: 8, right: 12, bottom: 0, left: 0 }} style={{ cursor: 'pointer' }}>
          <CartesianGrid stroke="var(--chart-grid)" strokeDasharray="3 3" vertical={false} />
          <XAxis dataKey="fecha" tickFormatter={tickDia} tick={EJE} tickLine={false} axisLine={{ stroke: 'var(--line)' }} ticks={marcasDias(serie)} interval={0} />
          <YAxis tickFormatter={formatSolesCorto} tick={EJE} tickLine={false} axisLine={false} width={64} {...(!presupuesto && sinValores(serie, mostrarIdeal ? ['acumulado', 'ideal', 'proyeccion'] : ['acumulado', 'proyeccion']) ? { domain: [0, 100], allowDataOverflow: true } : {})} />
          <Tooltip content={<TooltipDia formato={formato} mostrarIdeal={mostrarIdeal} serie={serie} variante="acumulado" presupuesto={presupuesto} cierre={cierre} />} cursor={{ stroke: 'var(--muted)', strokeDasharray: '3 3' }} wrapperStyle={{ outline: 'none', zIndex: 30 }} />
          <Area type="monotone" dataKey="acumulado" stroke="var(--chart-series-1)" strokeWidth={2.5} fill="var(--chart-series-1)" fillOpacity={0.12} connectNulls={false} dot={false} activeDot={{ r: 6, stroke: 'var(--surface)', strokeWidth: 2 }} isAnimationActive={false} name="Gasto acumulado" />
          {mostrarIdeal && <Line type="linear" dataKey="ideal" stroke="var(--muted)" strokeWidth={2} strokeDasharray="1 5" strokeLinecap="round" dot={false} activeDot={false} isAnimationActive={false} name="Ritmo ideal" />}
          <Line type="linear" dataKey="proyeccion" stroke="var(--chart-series-5)" strokeWidth={2.5} strokeDasharray="6 5" dot={false} activeDot={false} isAnimationActive={false} name="Cierre estimado" />
          {presupuesto && <ReferenceLine y={presupuesto.valor} className="linea-presupuesto" stroke="var(--chart-series-6)" strokeWidth={1.5} ifOverflow="extendDomain"
            label={{ value: `${presupuesto.etiqueta}: ${formatSoles(presupuesto.valor)}`, className: 'etiqueta-presupuesto', position: limiteAbajo ? 'insideBottomRight' : 'insideTopLeft', fill: 'var(--fg)', fontSize: 11, fontWeight: 600, stroke: 'var(--surface)', strokeWidth: 3, paintOrder: 'stroke' }} />}
          {dia && <ReferenceLine x={dia} stroke="var(--pri)" strokeWidth={2} label={{ value: tickDia(dia), position: 'top', fill: 'var(--pri)', fontSize: 11 }} />}
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  )
}

export function GraficoDiario({ serie, formato, dia, onDia }: Omit<GraficoTemporalProps, 'mostrarIdeal'>) {
  return (
    <div role="img" aria-label="Gasto por día del período. Selecciona una barra para filtrar por ese día." className="h-36 w-full" onClick={(e) => { const p = elementoPulsado(e, serie, 'bandas'); if (p) onDia(p.fecha) }}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={serie} margin={{ top: 4, right: 12, bottom: 0, left: 0 }} style={{ cursor: 'pointer' }}>
          <CartesianGrid stroke="var(--chart-grid)" strokeDasharray="3 3" vertical={false} />
          <XAxis dataKey="fecha" tickFormatter={tickDia} tick={EJE} tickLine={false} axisLine={{ stroke: 'var(--line)' }} ticks={marcasDias(serie)} interval={0} />
          <YAxis tickFormatter={formatSolesCorto} tick={EJE} tickLine={false} axisLine={false} width={64} tickCount={3} {...(sinValores(serie, ['gasto']) ? { domain: [0, 100], allowDataOverflow: true } : {})} />
          <Tooltip content={<TooltipDia formato={formato} mostrarIdeal={false} serie={serie} variante="diario" />} cursor={{ fill: 'var(--surface-2)' }} wrapperStyle={{ outline: 'none', zIndex: 30 }} />
          <Bar
            dataKey="gasto"
            name="Gasto diario"
            isAnimationActive={false}
            shape={(p: unknown) => {
              const props = p as { x: number; y: number; width: number; height: number; payload: PuntoGrafico }
              const seleccionada = dia === props.payload.fecha
              return <Rectangle {...props} radius={[3, 3, 0, 0]} fill={seleccionada ? 'var(--chart-highlight)' : 'var(--chart-series-1)'} fillOpacity={dia && !seleccionada ? 0.35 : 1} />
            }}
          />
          {dia && <ReferenceLine x={dia} stroke="var(--pri)" strokeWidth={2} strokeDasharray="3 3" />}
        </BarChart>
      </ResponsiveContainer>
    </div>
  )
}

/** Anillo neutro para un período sin gasto: reserva el mismo espacio y no representa ninguna categoría. */
export function DonaVacia() {
  return (
    <div className="relative size-48 shrink-0" role="img" aria-label={`Distribución del gasto por ámbito. Total ${formatSoles(0)}. Sin gasto que distribuir.`}>
      <svg viewBox="0 0 192 192" className="size-full" aria-hidden="true"><circle cx="96" cy="96" r="75" fill="none" stroke="var(--surface-2)" strokeWidth="26" /></svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="text-xs text-muted">Total</span>
        <span className="num text-base font-semibold text-valor">{formatSolesCorto(0)}</span>
      </div>
    </div>
  )
}

export interface SegmentoDona {
  id: string
  nombre: string
  valor: number
  cantidad: number
  fill: string
}

/**
 * Dona interactiva. El detalle del segmento se muestra en una tarjeta lateral, fuera del anillo, de modo que
 * nunca tapa el total central. También se activa al enfocar una fila de la leyenda (teclado).
 */
export function Dona({
  datos, total, seleccionado, onSeleccion, hoverExterno,
}: {
  datos: SegmentoDona[]
  total: number
  seleccionado: string | null
  onSeleccion: (id: string) => void
  /** Segmento resaltado desde la leyenda (hover o foco). */
  hoverExterno: string | null
}) {
  const [hover, setHover] = useState<string | null>(null)
  const activo = hoverExterno ?? hover
  const seg = datos.find((d) => d.id === activo) ?? null
  const suma = datos.reduce((s, d) => s + d.valor, 0)

  return (
    <div className="relative size-48 shrink-0" role="img" aria-label={`Distribución del gasto por ámbito. Total ${formatSoles(total)}. Selecciona un segmento o una fila de la lista para filtrar.`}>
      <ResponsiveContainer width="100%" height="100%">
        <PieChart>
          <Pie
            data={datos}
            dataKey="valor"
            nameKey="nombre"
            innerRadius={62}
            outerRadius={88}
            paddingAngle={2}
            stroke="var(--surface)"
            strokeWidth={2}
            isAnimationActive={false}
            onMouseEnter={(entry) => setHover((entry as unknown as { id?: string; payload?: { id?: string } }).id ?? (entry as unknown as { payload?: { id?: string } }).payload?.id ?? null)}
            onMouseLeave={() => setHover(null)}
            onClick={(entry) => {
              const id = (entry as unknown as { id?: string; payload?: { id?: string } }).id ?? (entry as unknown as { payload?: { id?: string } }).payload?.id
              if (id) onSeleccion(id)
            }}
            style={{ cursor: 'pointer', outline: 'none' }}
            shape={(p: unknown) => {
              const props = p as { payload: SegmentoDona; outerRadius: number } & Record<string, unknown>
              const sel = seleccionado === props.payload.id
              const dim = (seleccionado && !sel) || (activo && activo !== props.payload.id && !seleccionado)
              return <Sector {...(props as object)} outerRadius={props.outerRadius + (sel || activo === props.payload.id ? 6 : 0)} fill={props.payload.fill} fillOpacity={dim ? 0.4 : 1} />
            }}
          />
        </PieChart>
      </ResponsiveContainer>
      <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
        <span className="text-xs text-muted">{seleccionado ? 'Seleccionado' : 'Total'}</span>
        <span className="num text-base font-semibold">{formatSolesCorto(seleccionado ? (datos.find((d) => d.id === seleccionado)?.valor ?? 0) : suma)}</span>
      </div>
      {seg && (
        <div role="status" className={cn('anim-pop pointer-events-none absolute left-0 top-full z-20 mt-2 sm:left-full sm:top-2 sm:ml-3 sm:mt-0')}>
          <TooltipGrafico>
            <TTCabecera color={seg.fill} titulo={seg.nombre} />
            <TTPrincipal etiqueta="Importe" valor={formatSoles(seg.valor)} />
            <div className="flex flex-col gap-1">
              <TTMetrica etiqueta="Del total" valor={`${suma > 0 ? ((seg.valor / suma) * 100).toFixed(1) : '0.0'} %`} />
              <TTBarra pct={suma > 0 ? (seg.valor / suma) * 100 : 0} color={seg.fill} />
              <TTMetrica etiqueta="Movimientos" valor={seg.cantidad} />
            </div>
          </TooltipGrafico>
        </div>
      )}
    </div>
  )
}

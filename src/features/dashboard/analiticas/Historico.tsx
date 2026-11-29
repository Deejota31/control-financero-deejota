/** Pestaña Histórico: evolución mensual, presupuesto vs gasto real y evolución por ámbito, hasta el mes final del período elegido. */
import { ArrowRight, Calculator, ChartColumn, Coins, Layers, Percent, PiggyBank, Receipt, Scale, TrendingUp, TriangleAlert, Trophy, Wallet } from 'lucide-react'
import { useState } from 'react'
import { Bar, BarChart, CartesianGrid, Line, LineChart, Rectangle, ResponsiveContainer, Tooltip, XAxis, YAxis, type BarShapeProps } from 'recharts'
import { Button } from '@/components/ui/Button'
import { ItemIcon } from '@/components/ui/ItemIcon'
import { Cargando, SkGrafico } from '@/components/ui/Skeletons'
import { ErrorState } from '@/components/ui/States'
import { TooltipGrafico, TTAlerta, TTBarra, TTCabecera, TTMetrica, TTPie, TTPrincipal } from '@/components/ui/TooltipGrafico'
import { agruparMovimientos, filtrarMovimientos, finDeMes, mesesConHistorial, porcentaje, resumenMovimientos, totalActivo, ultimosMeses, type FiltrosMovimiento } from '@/domain/analiticas'
import { rangoComparable, textoVariacion } from '@/domain/dashboard'
import type { Catalogo } from '@/features/catalogo/useCatalogo'
import { useFondosRango } from '@/features/fondos/useFondos'
import { useGastosRango } from '@/features/gastos/useGastosRango'
import { cn } from '@/lib/cn'
import { colorVar } from '@/lib/icons'
import { formatFecha, formatMes, formatSoles, formatSolesCorto } from '@/lib/format'
import type { Gasto } from '@/lib/tipos'
import { elementoPulsado, Marca, PanelDetalle, Seccion, Segmentado } from './comun'
import { SkHistorico } from './esqueletos'
import { BarrasComparativas, IconoColor, Indicadores, SelectorMeses, Tendencia, useSeleccion } from './piezas'
import { TablaMovimientos } from './TablaMovimientos'
import { TarjetaFondo } from './TarjetaFondo'
import { usePresupuestosMeses, type PresupuestoMes } from './useAnaliticas'

const EJE = { fill: 'var(--chart-axis)', fontSize: 12 }
const ENVOLTORIO = { zIndex: 40, outline: 'none' }
const nombreMes = (mes: string) => formatMes(`${mes}-01`)
const corto = (mes: string) => `${nombreMes(mes).slice(0, 3)} ${mes.slice(2, 4)}`
/** Sin ningún valor que dibujar, el eje necesita un rango propio para seguir mostrando la línea base en cero. */
const ejeVacio = (vacio: boolean) => (vacio ? { domain: [0, 100] as [number, number], allowDataOverflow: true } : {})

interface Props { catalogo: Catalogo; filtros: FiltrosMovimiento; hasta: string; hoy: string; formato: string; verMes: (desde: string, hasta: string) => void }

interface Mes { mes: string; filas: Gasto[]; total: number; variacion: string; delta: number | null; enCurso: boolean }

const conCurso = (serie: Mes[], mes: string) => `${nombreMes(mes)}${serie.find((m) => m.mes === mes)?.enCurso ? ' · en curso' : ''}`

export default function Historico({ catalogo, filtros, hasta, hoy, formato, verMes }: Props) {
  const ancla = hasta.slice(0, 7)
  const doce = ultimosMeses(ancla, 12)
  const consulta = useGastosRango(`${doce[0]}-01`, finDeMes(ancla))
  const [rango, setRango] = useState<'3' | '6' | '12'>('6')
  const conDatos = mesesConHistorial(doce, consulta.data ?? [])
  // Sin historial se muestran los tres últimos meses en cero: los gráficos no desaparecen.
  const meses = conDatos.length ? conDatos.slice(-Number(rango)) : doce.slice(-3)
  const presupuestos = usePresupuestosMeses(meses, hoy)

  if (consulta.isError) return <ErrorState message="No se pudo cargar el histórico." onRetry={() => void consulta.refetch()} />
  if (consulta.isPending) return <SkHistorico />

  // El día elegido no aplica a una comparación mensual.
  const filtradas = filtrarMovimientos(consulta.data, { ...filtros, dia: '' })
  const serie: Mes[] = meses.map((mes) => {
    const desde = `${mes}-01`, fin = finDeMes(mes)
    const filas = filtradas.filter((g) => g.expense_date.startsWith(mes))
    const comp = rangoComparable(desde, fin, hoy)
    const actual = totalActivo(filas.filter((g) => g.expense_date <= comp.corte))
    const base = totalActivo(filtradas.filter((g) => g.expense_date >= comp.anterior.desde && g.expense_date <= comp.anterior.hasta))
    // Sin registros en el período anterior (antes del primer mes con historial) no hay comparación.
    const comparable = comp.comparable && conDatos.length > 0 && comp.anterior.desde.slice(0, 7) >= conDatos[0]
    const v = textoVariacion({ diaElegido: false, comparable, actual, anterior: base })
    return { mes, filas, total: totalActivo(filas), variacion: v.valor, delta: v.pct === null ? null : actual - base, enCurso: comp.parcial }
  })
  const firma = JSON.stringify([filtros, hasta])
  const cuantos = `Solo hay ${conDatos.length} ${conDatos.length === 1 ? 'mes' : 'meses'} con historial`
  const selector = (
    <Segmentado etiqueta="Meses del histórico" valor={rango} onCambio={setRango} opciones={[
      { id: '3', nombre: '3 meses' },
      { id: '6', nombre: '6 meses', inactivo: conDatos.length > 3 ? undefined : cuantos },
      { id: '12', nombre: '12 meses', inactivo: conDatos.length > 6 ? undefined : cuantos },
    ]} />
  )

  return (
    <div className="flex min-w-0 flex-col gap-4">
      {!conDatos.length && <p role="note" className="rounded-lg bg-info-soft px-3 py-2 text-sm text-info">Todavía no hay historial: se muestran los últimos meses en cero.</p>}
      <Evolucion firma={firma} serie={serie} selector={selector} catalogo={catalogo} formato={formato} verMes={verMes} />
      {presupuestos.error ? <ErrorState message="No se pudieron cargar los presupuestos." onRetry={presupuestos.reintentar} />
        : presupuestos.cargando ? <Cargando etiqueta="Cargando presupuestos"><SkGrafico /></Cargando>
          : <Presupuestos firma={firma} serie={serie} presupuestos={presupuestos.porMes} catalogo={catalogo} formato={formato} filtrado={Boolean(filtros.ambito || filtros.categoria || filtros.subcategoria || filtros.medio || filtros.tipo)} />}
      <PorAmbito firma={firma} serie={serie} catalogo={catalogo} formato={formato} filtradas={filtradas} hoy={hoy} />
    </div>
  )
}

function TooltipMes({ active, payload, serie, catalogo, formato }: { active?: boolean; payload?: readonly { payload: { mes: string } }[]; serie: Mes[]; catalogo: Catalogo; formato: string }) {
  const m = active && payload?.length ? serie.find((x) => x.mes === payload[0].payload.mes) : null
  if (!m) return null
  const r = resumenMovimientos(m.filas)
  const diaMayor = [...m.filas.reduce((mapa, g) => mapa.set(g.expense_date, [...(mapa.get(g.expense_date) ?? []), g]), new Map<string, Gasto[]>())].map(([fecha, f]) => ({ fecha, total: totalActivo(f) })).sort((a, b) => b.total - a.total)[0]
  const ambitos = agruparMovimientos(m.filas, 'ambito_id').slice(0, 3)
  return (
    <TooltipGrafico ancho="ancho">
      <TTCabecera titulo={conCurso(serie, m.mes)} />
      <TTPrincipal etiqueta="Gasto total" valor={formatSoles(m.total)} />
      <div className="flex flex-col gap-1">
        <TTMetrica etiqueta="Movimientos" valor={r.cantidad} />
        {r.cantidad > 0 && <TTMetrica etiqueta="Promedio por movimiento" valor={formatSoles(r.promedio)} />}
        {diaMayor && diaMayor.total > 0 && <TTMetrica etiqueta="Día de mayor gasto" valor={`${formatFecha(diaMayor.fecha, formato)} · ${formatSoles(diaMayor.total)}`} />}
      </div>
      {m.delta !== null && <TTAlerta tono={m.delta > 0 ? 'bad' : 'ok'}><span>{m.delta > 0 ? '▲ Más' : '▼ Menos'} que el mes anterior</span><span className="num whitespace-nowrap font-semibold">{m.variacion}</span></TTAlerta>}
      {ambitos.length > 0 && <div className="flex flex-col gap-1 border-t border-line/70 pt-2">{ambitos.map((g) => { const a = catalogo.ambitos.find((x) => x.id === g.id); return <TTMetrica key={g.id} etiqueta={<span className="inline-flex items-center gap-1.5"><ItemIcon name={a?.icon_key} color={a?.color_css} className="size-3.5" />{a?.name}</span>} valor={formatSoles(g.total)} /> })}</div>}
      <TTPie>Pulsa para ver el detalle</TTPie>
    </TooltipGrafico>
  )
}

function Evolucion({ firma, serie, selector, catalogo, formato, verMes }: { firma: string; serie: Mes[]; selector: React.ReactNode; catalogo: Catalogo; formato: string; verMes: Props['verMes'] }) {
  const [tipo, setTipo] = useState<'barras' | 'lineas'>('barras')
  const [elegido, setElegido] = useSeleccion(firma, '')
  const sel = serie.find((m) => m.mes === elegido)
  const datos = serie.map((m) => ({ mes: m.mes, total: m.total }))
  const ejes = <><CartesianGrid stroke="var(--chart-grid)" strokeDasharray="3 3" vertical={false} /><XAxis dataKey="mes" tick={EJE} tickFormatter={corto} tickLine={false} axisLine={{ stroke: 'var(--line)' }} /><YAxis tick={EJE} width={64} tickFormatter={formatSolesCorto} tickLine={false} axisLine={false} {...ejeVacio(datos.every((d) => !d.total))} /><Tooltip content={(p) => <TooltipMes {...(p as unknown as { active?: boolean; payload?: { payload: { mes: string } }[] })} serie={serie} catalogo={catalogo} formato={formato} />} cursor={{ fill: 'var(--surface-2)', stroke: 'var(--line-strong)' }} wrapperStyle={ENVOLTORIO} /></>
  const detalle = sel && (() => {
    const porDia = [...new Set(sel.filas.map((g) => g.expense_date))].map((fecha) => ({ fecha, total: totalActivo(sel.filas.filter((g) => g.expense_date === fecha)) })).sort((a, b) => b.total - a.total)[0]
    return { porDia, ambitos: agruparMovimientos(sel.filas, 'ambito_id').slice(0, 3) }
  })()
  return (
    <Seccion titulo="Evolución mensual" descripcion="Gasto total por mes. El mes en curso se compara con el mismo tramo del anterior." icono={ChartColumn} acento="indigo"
      derecha={<div className="flex flex-wrap gap-2"><Segmentado etiqueta="Presentación" valor={tipo} onCambio={setTipo} opciones={[{ id: 'barras', nombre: 'Barras' }, { id: 'lineas', nombre: 'Líneas' }]} />{selector}</div>}>
      <div className="h-72 min-w-0 cursor-pointer" role="img" aria-label={`Gasto mensual: ${serie.map((m) => `${nombreMes(m.mes)} ${formatSoles(m.total)}`).join(', ')}`} onClick={(e) => { const d = elementoPulsado(e, datos, tipo === 'barras' ? 'bandas' : 'puntos'); if (d) setElegido(d.mes) }}>
        <ResponsiveContainer>
          {tipo === 'barras' ? (
            <BarChart data={datos} margin={{ top: 8, right: 8 }}>{ejes}
              <Bar dataKey="total" maxBarSize={56} animationDuration={400} shape={(p: BarShapeProps) => { const m = (p as unknown as { payload: { mes: string } }).payload.mes; return <Rectangle {...p} radius={[8, 8, 0, 0]} fill="var(--chart-series-1)" fillOpacity={elegido && elegido !== m ? 0.35 : 1} stroke={elegido === m ? 'var(--fg)' : 'none'} strokeWidth={1.5} /> }} />
            </BarChart>
          ) : (
            <LineChart data={datos} margin={{ left: 0, right: 28, top: 8 }}>{ejes}
              <Line dataKey="total" type="monotone" stroke="var(--chart-series-1)" strokeWidth={3} dot={{ r: 5, fill: 'var(--surface)', stroke: 'var(--chart-series-1)', strokeWidth: 3 }} activeDot={{ r: 8 }} animationDuration={400} />
            </LineChart>
          )}
        </ResponsiveContainer>
      </div>
      <SelectorMeses meses={serie.map((m) => m.mes)} elegido={elegido} onElegir={setElegido} titulo={(m) => conCurso(serie, m)} texto={(m) => { const d = serie.find((x) => x.mes === m)!; return <span className="flex flex-wrap items-center justify-center gap-1.5">{formatSoles(d.total)}<Tendencia delta={d.delta} texto={d.variacion} /></span> }} />
      {sel && detalle && (
        <PanelDetalle titulo={`Detalle de ${nombreMes(sel.mes)}`} onCerrar={() => setElegido('')}>
          <Indicadores etiqueta="Indicadores del mes" datos={[
            { etiqueta: 'Variación mensual', valor: sel.delta === null ? sel.variacion : `${sel.variacion} · ${sel.delta >= 0 ? '+' : '−'}${formatSoles(Math.abs(sel.delta))}`, icono: TrendingUp, acento: 'violet' },
            { etiqueta: 'Día de mayor gasto', valor: formatSoles(detalle.porDia?.total ?? 0), nota: detalle.porDia ? formatFecha(detalle.porDia.fecha, formato) : 'Sin gastos', icono: Trophy, acento: 'amber' },
          ]} />
          <h4 className="text-sm font-bold">Principales ámbitos</h4>
          <BarrasComparativas etiqueta="Principales ámbitos" barras={detalle.ambitos.map((g) => { const a = catalogo.ambitos.find((x) => x.id === g.id); return { id: g.id, nombre: a?.name ?? 'Ámbito', valor: g.total, icono: a?.icon_key, color: a?.color_css } })} />
          <div><Button onClick={() => verMes(`${sel.mes}-01`, finDeMes(sel.mes))}>Ver análisis del mes <ArrowRight className="size-4" aria-hidden="true" /></Button></div>
          <TablaMovimientos key={sel.mes} filas={sel.filas.map((gasto) => ({ gasto }))} catalogo={catalogo} formato={formato} etiqueta="Gastos del mes" />
        </PanelDetalle>
      )}
    </Seccion>
  )
}

interface DatoPresupuesto { mes: string; total: number; asignado: number | null; estado: string; diferencia: number | null; pct: number | null; activos: number }

function TooltipPresupuesto({ active, payload, datos, serie, filtrado }: { active?: boolean; payload?: readonly { payload: { mes: string } }[]; datos: DatoPresupuesto[]; serie: Mes[]; filtrado: boolean }) {
  const d = active && payload?.length ? datos.find((x) => x.mes === payload[0].payload.mes) : null
  if (!d) return null
  return (
    <TooltipGrafico ancho="ancho">
      <TTCabecera titulo={conCurso(serie, d.mes)} subtitulo={d.estado} />
      <TTPrincipal etiqueta="Gasto real" valor={formatSoles(d.total)} />
      {d.asignado !== null ? (
        <div className="flex flex-col gap-1">
          <TTMetrica etiqueta="Presupuesto asignado" valor={formatSoles(d.asignado)} />
          <TTMetrica etiqueta="Diferencia" valor={`${d.diferencia! < 0 ? '−' : '+'}${formatSoles(Math.abs(d.diferencia!))}`} />
          {d.pct !== null && <><TTMetrica etiqueta="Consumo" valor={`${d.pct.toFixed(1)} %`} /><TTBarra pct={d.pct} color={d.diferencia! < 0 ? 'var(--bad)' : 'var(--pri)'} /></>}
          <TTMetrica etiqueta="Fondos activos" valor={d.activos} />
        </div>
      ) : <p className="text-xs text-muted">{filtrado ? 'El presupuesto no se reparte entre filtros.' : 'Este mes no tiene fondos configurados.'}</p>}
      {d.diferencia !== null && <TTAlerta tono={d.diferencia < 0 ? 'bad' : 'ok'}><span>{d.diferencia < 0 ? '▲ Exceso' : '✓ Disponible'}</span><span className="num whitespace-nowrap font-semibold">{formatSoles(Math.abs(d.diferencia))}</span></TTAlerta>}
      <TTPie>Pulsa para ver el detalle</TTPie>
    </TooltipGrafico>
  )
}

/** Barra del gasto: el tramo que supera el presupuesto lleva trama y rótulo, no solo otro color. */
function BarraReal(p: BarShapeProps & { elegido: string }) {
  const d = (p as unknown as { payload: DatoPresupuesto }).payload
  const { x = 0, y = 0, width = 0, height = 0 } = p as { x?: number; y?: number; width?: number; height?: number }
  const exceso = d.asignado !== null && d.total > d.asignado ? height * (1 - d.asignado / d.total) : 0
  return (
    <g opacity={p.elegido && p.elegido !== d.mes ? 0.35 : 1}>
      <Rectangle x={x} y={y} width={width} height={height} radius={[6, 6, 0, 0]} fill="var(--chart-series-1)" />
      {exceso > 0 && <><rect data-exceso={d.mes} x={x} y={y} width={width} height={exceso} rx={4} fill="var(--bad)" /><rect x={x} y={y} width={width} height={exceso} rx={4} fill="url(#trama-exceso)" /><text x={x + width / 2} y={y - 6} textAnchor="middle" fontSize={11} fontWeight={700} fill="var(--bad)">▲ Exceso</text></>}
    </g>
  )
}

function Presupuestos({ firma, serie, presupuestos, catalogo, formato, filtrado }: { firma: string; serie: Mes[]; presupuestos: Map<string, PresupuestoMes>; catalogo: Catalogo; formato: string; filtrado: boolean }) {
  const [elegido, setElegido] = useSeleccion(firma, '')
  const datos: DatoPresupuesto[] = serie.map((m) => {
    const p = presupuestos.get(m.mes)
    const asignado = filtrado ? null : (p?.asignado ?? null)
    const diferencia = asignado === null ? null : Math.round((asignado - m.total) * 100) / 100
    const pct = asignado ? porcentaje(m.total, asignado) : null
    const estado = asignado === null ? (filtrado ? 'No comparable con filtros' : 'Sin presupuesto configurado') : diferencia! < 0 ? 'Excedido' : (pct ?? 0) >= 85 ? 'Cerca del límite' : 'Dentro del presupuesto'
    return { mes: m.mes, total: m.total, asignado, diferencia, pct, estado, activos: p?.fondos.length ?? 0 }
  })
  const texto = (mes: string) => { const d = datos.find((x) => x.mes === mes)!; return d.diferencia === null ? d.estado : d.diferencia < 0 ? `▲ Exceso ${formatSoles(-d.diferencia)}` : `Disponible ${formatSoles(d.diferencia)}` }
  const sel = datos.find((x) => x.mes === elegido)
  const mesSel = serie.find((m) => m.mes === elegido)
  return (
    <Seccion titulo="Presupuesto vs gasto real" descripcion="Presupuesto es lo asignado a los fondos del mes; gasto real, lo registrado. Los fondos en dólares se valorizan como en el presupuesto consolidado." icono={Scale} acento="teal">
      {filtrado && <p role="note" className="rounded-lg bg-info-soft px-3 py-2 text-sm text-info">El presupuesto no se reparte entre filtros: se muestra solo el gasto filtrado.</p>}
      <div className="h-72 min-w-0 cursor-pointer" role="img" aria-label={`Presupuesto y gasto por mes: ${datos.map((d) => `${nombreMes(d.mes)} ${texto(d.mes)}`).join(', ')}`} onClick={(e) => { const d = elementoPulsado(e, datos, 'bandas'); if (d) setElegido(d.mes) }}>
        <ResponsiveContainer>
          <BarChart data={datos} barGap={4} margin={{ top: 22, right: 8 }}>
            <defs><pattern id="trama-exceso" patternUnits="userSpaceOnUse" width="6" height="6" patternTransform="rotate(45)"><rect width="2.5" height="6" fill="var(--surface)" opacity="0.65" /></pattern></defs>
            <CartesianGrid stroke="var(--chart-grid)" strokeDasharray="3 3" vertical={false} /><XAxis dataKey="mes" tick={EJE} tickFormatter={corto} tickLine={false} axisLine={{ stroke: 'var(--line)' }} /><YAxis tick={EJE} width={64} tickFormatter={formatSolesCorto} tickLine={false} axisLine={false} {...ejeVacio(datos.every((d) => !d.total && !d.asignado))} />
            <Tooltip content={(p) => <TooltipPresupuesto {...(p as unknown as { active?: boolean; payload?: { payload: { mes: string } }[] })} datos={datos} serie={serie} filtrado={filtrado} />} cursor={{ fill: 'var(--surface-2)' }} wrapperStyle={ENVOLTORIO} />
            <Bar dataKey="asignado" name="Presupuesto" fill="color-mix(in srgb, var(--chart-series-1) 24%, var(--surface))" stroke="var(--chart-series-1)" strokeDasharray="4 3" radius={[6, 6, 0, 0]} maxBarSize={44} animationDuration={400} />
            <Bar dataKey="total" name="Gasto real" maxBarSize={44} animationDuration={400} shape={(s: BarShapeProps) => <BarraReal {...s} elegido={elegido} />} />
          </BarChart>
        </ResponsiveContainer>
      </div>
      <div className="flex flex-wrap justify-center gap-4"><Marca color="color-mix(in srgb, var(--chart-series-1) 24%, var(--surface))" texto="Presupuesto asignado" /><Marca color="var(--chart-series-1)" texto="Gasto real" /><Marca color="repeating-linear-gradient(45deg, var(--bad) 0 3px, var(--surface) 3px 5px)" texto="Exceso sobre el presupuesto" /></div>
      <SelectorMeses meses={serie.map((m) => m.mes)} elegido={elegido} onElegir={setElegido} titulo={(m) => conCurso(serie, m)} texto={texto} />
      {sel && mesSel && (
        <PanelDetalle titulo={`Presupuesto de ${nombreMes(sel.mes)}`} onCerrar={() => setElegido('')}>
          <Indicadores etiqueta="Resumen presupuestario" datos={[
            { etiqueta: 'Presupuesto', valor: sel.asignado === null ? 'Sin dato' : formatSoles(sel.asignado), nota: sel.asignado === null ? sel.estado : `${sel.activos} ${sel.activos === 1 ? 'fondo activo' : 'fondos activos'}`, icono: PiggyBank },
            { etiqueta: 'Gasto ejecutado', valor: formatSoles(sel.total), nota: `${resumenMovimientos(mesSel.filas).cantidad} movimientos`, icono: Coins, acento: 'sky' },
            { etiqueta: sel.diferencia !== null && sel.diferencia < 0 ? 'Exceso' : 'Disponible', valor: sel.diferencia === null ? 'Sin dato' : formatSoles(Math.abs(sel.diferencia)), nota: sel.estado, icono: sel.diferencia !== null && sel.diferencia < 0 ? TriangleAlert : Wallet, acento: sel.diferencia !== null && sel.diferencia < 0 ? 'red' : 'green' },
            { etiqueta: 'Consumo', valor: sel.pct === null ? 'Sin datos comparables' : `${sel.pct.toFixed(1)} %`, icono: Percent, acento: 'violet' },
          ]} />
          {!filtrado && <FondosDelMes mes={sel.mes} fondos={presupuestos.get(sel.mes)?.fondos ?? []} />}
          <TablaMovimientos key={sel.mes} filas={mesSel.filas.map((gasto) => ({ gasto }))} catalogo={catalogo} formato={formato} etiqueta="Gastos del presupuesto" />
        </PanelDetalle>
      )}
    </Seccion>
  )
}

function FondosDelMes({ mes, fondos }: { mes: string; fondos: PresupuestoMes['fondos'] }) {
  const detalle = useFondosRango(`${mes}-01`, finDeMes(mes))
  if (!fondos.length) return <p className="rounded-lg border border-dashed border-line px-3 py-4 text-center text-sm text-muted">Sin presupuesto configurado en este mes.</p>
  return (
    <>
      <h4 className="text-sm font-bold">Fondos del mes</h4>
      <ul aria-label="Fondos implicados" className="grid gap-2 md:grid-cols-2 xl:grid-cols-3">
        {fondos.map((f) => { const x = detalle.data?.find((y) => y.id === f.fund_id); return <li key={f.fund_id} className="min-w-0"><TarjetaFondo fondo={f} icono={x?.icon_key} color={x?.color_token} /></li> })}
      </ul>
    </>
  )
}

function PorAmbito({ firma, serie, catalogo, formato, filtradas, hoy }: { firma: string; serie: Mes[]; catalogo: Catalogo; formato: string; filtradas: Gasto[]; hoy: string }) {
  const [modo, setModo] = useState<'agrupadas' | 'apiladas' | 'lineas'>('apiladas')
  const [elegidos, setElegidos] = useState<string[]>([])
  const [sel, setSel] = useSeleccion<{ ambito: string; mes: string } | null>(firma, null)
  /** Serie bajo el cursor: distingue el detalle de un segmento del resumen del mes. */
  const [activa, setActiva] = useState('')
  const enSerie = filtradas.filter((g) => serie.some((m) => g.expense_date.startsWith(m.mes)))
  const conGasto = agruparMovimientos(enSerie, 'ambito_id').map((g) => catalogo.ambitos.find((a) => a.id === g.id)).filter((a) => a !== undefined)
  // Sin gasto se muestran los ámbitos activos en cero.
  const ofrecidos = conGasto.length ? conGasto : catalogo.ambitos.filter((a) => a.is_active)
  const visibles = ofrecidos.filter((a) => !elegidos.length || elegidos.includes(a.id))
  const suma = (ambito: string, mes: Mes) => totalActivo(mes.filas.filter((g) => g.ambito_id === ambito))
  const porMes = serie.map((m) => ({ mes: m.mes, ...Object.fromEntries(visibles.map((a) => [a.id, suma(a.id, m)])) }))
  const datosDe = (ambito: string, mesId: string) => {
    const i = serie.findIndex((m) => m.mes === mesId)
    if (i < 0) return null
    const mes = serie[i], filas = mes.filas.filter((g) => g.ambito_id === ambito), total = totalActivo(filas)
    const comp = rangoComparable(`${mes.mes}-01`, finDeMes(mes.mes), hoy)
    const anterior = i === 0 ? null : totalActivo(filtradas.filter((g) => g.ambito_id === ambito && g.expense_date >= comp.anterior.desde && g.expense_date <= comp.anterior.hasta))
    const actual = totalActivo(filas.filter((g) => g.expense_date <= comp.corte))
    const v = textoVariacion({ diaElegido: false, comparable: comp.comparable && anterior !== null, actual, anterior: anterior ?? 0 })
    return { filas, total, pct: porcentaje(total, mes.total), variacion: v.valor, delta: v.pct === null ? null : actual - (anterior ?? 0), cantidad: resumenMovimientos(filas).cantidad, categorias: agruparMovimientos(filas, 'categoria_id') }
  }
  const detalle = sel && datosDe(sel.ambito, sel.mes)
  const ambito = (id: string) => catalogo.ambitos.find((a) => a.id === id)
  const categoria = (id: string) => catalogo.categorias.find((c) => c.id === id)
  const ultimo = serie[serie.length - 1]

  const contenidoTooltip = ({ active, payload }: { active?: boolean; payload?: readonly { payload: { mes: string } }[] }) => {
    if (!active || !payload?.length) return null
    const mesId = payload[0].payload.mes
    const d = activa ? datosDe(activa, mesId) : null
    if (activa && d) {
      const a = ambito(activa)
      return (
        <TooltipGrafico ancho="ancho">
          <TTCabecera icono={<ItemIcon name={a?.icon_key} color={a?.color_css} />} titulo={a?.name ?? 'Ámbito'} subtitulo={conCurso(serie, mesId)} />
          <TTPrincipal etiqueta="Gasto del ámbito" valor={formatSoles(d.total)} />
          <div className="flex flex-col gap-1">
            <TTMetrica etiqueta="Del gasto del mes" valor={d.pct === null ? '—' : `${d.pct.toFixed(1)} %`} />
            {d.pct !== null && <TTBarra pct={d.pct} color={colorVar(a?.color_css)} />}
            <TTMetrica etiqueta="Movimientos" valor={d.cantidad} />
            <TTMetrica etiqueta="Vs mes anterior" valor={d.variacion} />
            {d.categorias[0] && <TTMetrica etiqueta="Categoría principal" valor={categoria(d.categorias[0].id)?.name ?? '—'} />}
          </div>
          <TTPie>Pulsa para ver el detalle</TTPie>
        </TooltipGrafico>
      )
    }
    const mes = serie.find((m) => m.mes === mesId)!
    const filas = visibles.map((a) => ({ a, t: suma(a.id, mes) })).filter((x) => x.t > 0).sort((x, y) => y.t - x.t)
    return (
      <TooltipGrafico ancho="ancho">
        <TTCabecera titulo={conCurso(serie, mesId)} subtitulo="Resumen del mes" />
        <TTPrincipal etiqueta="Total mostrado" valor={formatSoles(filas.reduce((s, x) => s + x.t, 0))} />
        <div className="flex flex-col gap-1">{filas.length ? filas.map((x) => <TTMetrica key={x.a.id} etiqueta={<span className="inline-flex items-center gap-1.5"><ItemIcon name={x.a.icon_key} color={x.a.color_css} className="size-3.5" />{x.a.name}</span>} valor={formatSoles(x.t)} />) : <p className="text-xs text-muted">Sin gastos.</p>}</div>
      </TooltipGrafico>
    )
  }
  const vacio = porMes.every((m) => visibles.every((a) => !(m as unknown as Record<string, number>)[a.id]))
  const ejes = <><CartesianGrid stroke="var(--chart-grid)" strokeDasharray="3 3" vertical={false} /><XAxis dataKey="mes" tick={EJE} tickFormatter={corto} tickLine={false} axisLine={{ stroke: 'var(--line)' }} /><YAxis tick={EJE} width={64} tickFormatter={formatSolesCorto} tickLine={false} axisLine={false} {...ejeVacio(vacio)} /><Tooltip content={(p) => contenidoTooltip(p as unknown as Parameters<typeof contenidoTooltip>[0])} cursor={{ fill: 'var(--surface-2)', stroke: 'var(--line-strong)' }} wrapperStyle={ENVOLTORIO} /></>
  const chip = (on: boolean) => cn('inline-flex min-h-9 items-center gap-1.5 rounded-full border px-3 text-xs font-semibold transition-colors', on ? 'border-pri bg-pri-soft text-pri' : 'border-line text-muted hover:bg-surface-2')
  return (
    <Seccion titulo="Evolución por ámbito" descripcion="Compara cuánto gastaste en cada ámbito. Pulsa una barra o un importe de la tabla para ver el detalle." icono={Layers} acento="violet"
      derecha={<Segmentado etiqueta="Modo de comparación" valor={modo} onCambio={(v) => { setModo(v); setActiva('') }} opciones={[{ id: 'apiladas', nombre: 'Apiladas' }, { id: 'agrupadas', nombre: 'Agrupadas' }, { id: 'lineas', nombre: 'Líneas' }]} />}>
      <div className="flex flex-wrap justify-center gap-1.5" role="group" aria-label="Ámbitos a comparar">
        <button type="button" aria-pressed={!elegidos.length} onClick={() => setElegidos([])} className={chip(!elegidos.length)}>Todos</button>
        {ofrecidos.map((a) => <button key={a.id} type="button" aria-pressed={elegidos.includes(a.id)} onClick={() => setElegidos((e) => (e.includes(a.id) ? e.filter((x) => x !== a.id) : [...e, a.id]))} className={chip(elegidos.includes(a.id))}><ItemIcon name={a.icon_key} color={a.color_css} className="size-3.5" />{a.name}</button>)}
      </div>
      <div className="h-80 min-w-0" role="img" aria-label="Gasto por ámbito y mes. El detalle está en la tabla siguiente." onMouseLeave={() => setActiva('')}
        onClick={(e) => { if (modo !== 'lineas' || !activa) return; const d = elementoPulsado(e, porMes, 'puntos'); if (d) setSel({ ambito: activa, mes: d.mes }) }}>
        <ResponsiveContainer>
          {modo === 'lineas' ? (
            <LineChart data={porMes} margin={{ left: 0, right: 28, top: 8 }}>{ejes}
              {visibles.map((a) => <Line key={a.id} dataKey={a.id} name={a.name} type="monotone" stroke={colorVar(a.color_css)} strokeWidth={activa === a.id ? 4 : 2.5} strokeOpacity={activa && activa !== a.id ? 0.35 : 1} dot={{ r: 4, fill: colorVar(a.color_css) }} activeDot={{ r: 6 }} onMouseEnter={() => setActiva(a.id)} onMouseLeave={() => setActiva('')} className="cursor-pointer" animationDuration={400} />)}
            </LineChart>
          ) : (
            <BarChart data={porMes} barGap={2} margin={{ top: 8, right: 8 }}>{ejes}
              {visibles.map((a) => <Bar key={a.id} dataKey={a.id} name={a.name} stackId={modo === 'apiladas' ? 'a' : undefined} fill={colorVar(a.color_css)} stroke="var(--surface)" strokeWidth={modo === 'apiladas' ? 2 : 1} maxBarSize={modo === 'apiladas' ? 64 : 18} fillOpacity={activa && activa !== a.id ? 0.45 : 1} animationDuration={400} className="cursor-pointer" onMouseEnter={() => setActiva(a.id)} onMouseLeave={() => setActiva('')} onClick={(d) => setSel({ ambito: a.id, mes: (d as unknown as { payload: { mes: string } }).payload.mes })} />)}
            </BarChart>
          )}
        </ResponsiveContainer>
      </div>
      {/* En pantallas estrechas cada ámbito se muestra como una tarjeta; es la misma tabla. */}
      <div className="relative overflow-x-auto rounded-lg border border-line">
        <table className="w-full text-sm max-sm:block">
          <caption className="sr-only">Gasto por ámbito y mes</caption>
          <thead className="bg-surface-2 text-xs text-muted max-sm:sr-only"><tr><th scope="col" className="sticky left-0 bg-surface-2 px-3 py-2 text-left">Ámbito</th>{serie.map((m) => <th key={m.mes} scope="col" className="px-1 py-2 text-right">{corto(m.mes)}</th>)}<th scope="col" className="px-3 py-2 text-right">Último cambio</th></tr></thead>
          <tbody className="divide-y divide-line max-sm:block">
            {visibles.map((a) => {
              const marcada = sel?.ambito === a.id, v = datosDe(a.id, ultimo.mes)!
              return (
                <tr key={a.id} className={cn('transition-colors max-sm:grid max-sm:grid-cols-3 max-sm:gap-x-1 max-sm:p-2', marcada ? 'bg-pri-soft' : 'hover:bg-surface-2/60')}>
                  <th scope="row" className={cn('sticky left-0 px-3 py-1 text-left font-semibold max-sm:static max-sm:col-span-3 max-sm:bg-transparent max-sm:px-0', marcada ? 'bg-pri-soft' : 'bg-surface')}><span className="flex items-center gap-2 whitespace-nowrap"><IconoColor icono={a.icon_key} color={a.color_css} className="size-7" />{a.name}</span></th>
                  {serie.map((m) => <td key={m.mes} className="px-1 text-right max-sm:px-0 max-sm:text-center"><span aria-hidden="true" className="block text-[0.6875rem] font-semibold text-muted sm:hidden">{corto(m.mes)}</span><button type="button" aria-label={`${a.name}, ${nombreMes(m.mes)}: ${formatSoles(suma(a.id, m))}`} aria-pressed={marcada && sel?.mes === m.mes} onClick={() => setSel({ ambito: a.id, mes: m.mes })} className={cn('num min-h-9 whitespace-nowrap rounded-md border px-1 text-xs sm:px-1.5 sm:text-sm', marcada && sel?.mes === m.mes ? 'border-pri bg-surface font-bold' : 'border-transparent hover:border-line-strong')}>{formatSoles(suma(a.id, m))}</button></td>)}
                  <td className="whitespace-nowrap px-3 text-right max-sm:col-span-3 max-sm:px-0 max-sm:pt-1 max-sm:text-center"><Tendencia delta={v.delta} texto={v.delta === null ? v.variacion : `${v.delta >= 0 ? '+' : '−'}${formatSoles(Math.abs(v.delta))} · ${v.variacion}`} /></td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-muted">«Último cambio» compara {nombreMes(ultimo.mes)}{ultimo.enCurso ? ' (en curso, mismo tramo)' : ''} con el mes anterior.</p>
      {sel && detalle && (
        <PanelDetalle titulo={`${ambito(sel.ambito)?.name} · ${nombreMes(sel.mes)}`} onCerrar={() => setSel(null)}>
          <Indicadores etiqueta="Indicadores del ámbito" datos={[
            { etiqueta: 'Participación en el mes', valor: detalle.pct === null ? '—' : `${detalle.pct.toFixed(1)} %`, icono: Percent, acento: 'violet' },
            { etiqueta: 'Variación vs mes anterior', valor: detalle.variacion, icono: TrendingUp, acento: 'amber' },
            { etiqueta: 'Categorías con gasto', valor: detalle.categorias.length, icono: Receipt, acento: 'sky' },
            { etiqueta: 'Categoría principal', valor: formatSoles(detalle.categorias[0]?.total ?? 0), nota: detalle.categorias[0] ? categoria(detalle.categorias[0].id)?.name : 'Sin gastos', icono: Calculator, acento: 'teal' },
          ]} />
          <h4 className="text-sm font-bold">Principales categorías</h4>
          <BarrasComparativas etiqueta="Principales categorías" barras={detalle.categorias.slice(0, 6).map((g) => ({ id: g.id, nombre: categoria(g.id)?.name ?? 'Categoría', valor: g.total, icono: categoria(g.id)?.icon_key, color: categoria(g.id)?.color_css, nota: `${g.cantidad} movimientos` }))} />
          <TablaMovimientos key={`${sel.ambito}${sel.mes}`} filas={detalle.filas.map((gasto) => ({ gasto }))} catalogo={catalogo} formato={formato} etiqueta="Gastos del ámbito" />
        </PanelDetalle>
      )}
    </Seccion>
  )
}
